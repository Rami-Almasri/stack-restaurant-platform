<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Services\Builder\CatalogCache;
use App\Services\Support\AuditLogger;
use App\Support\Media;
use App\Support\Validation\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        $cats = Category::where('restaurant_id', $this->restaurant()->id)->withCount('products')->orderBy('sort')->get();

        return $this->ok($cats->map(fn ($c) => $this->present($c)));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug($data['slug'] ?? $data['name']['en']);
        $cat = Category::create($data + ['restaurant_id' => $this->restaurant()->id]);
        $this->audit->log('category.created', $cat);
        CatalogCache::bump();

        return $this->ok($this->present($cat), 'Category created.', 201);
    }

    public function update(Request $request, Category $category): JsonResponse
    {
        $this->scope($category);
        $data = $this->validated($request, $category);
        if (isset($data['slug'])) {
            $data['slug'] = $this->uniqueSlug($data['slug'], $category->id);
        }
        $category->fill($data);
        $changes = AuditLogger::diff($category);
        $category->save();
        $this->audit->log('category.updated', $category, $changes);
        CatalogCache::bump();

        return $this->ok($this->present($category));
    }

    public function destroy(Category $category): JsonResponse
    {
        $this->scope($category);
        abort_if($category->products()->exists(), 409, 'Move or delete this category\'s products first.');
        $category->delete();
        $this->audit->log('category.deleted', $category);
        CatalogCache::bump();

        return $this->ok(null, 'Category deleted.');
    }

    public function reorder(Request $request): JsonResponse
    {
        $ids = $request->validate(['ids' => ['required', 'array'], 'ids.*' => ['integer']])['ids'];
        foreach ($ids as $i => $id) {
            Category::where('restaurant_id', $this->restaurant()->id)->whereKey($id)->update(['sort' => $i]);
        }
        CatalogCache::bump();

        return $this->ok(null);
    }

    private function validated(Request $request, ?Category $existing = null): array
    {
        return $request->validate(array_merge(
            Rules::translatable('name', ! $existing, 80),
            Rules::translatable('description', false, 500),
            Rules::imagePath('image_path'),
            [
                'slug' => ['nullable', 'string', 'max:80', 'regex:/^[a-z0-9-]+$/'],
                'icon' => ['nullable', 'string', 'max:32'],
                'sort' => ['nullable', 'integer', 'min:0'],
                'is_active' => ['sometimes', 'boolean'],
                'seo' => ['nullable', 'array'], 'seo.title' => ['nullable', 'string', 'max:70'], 'seo.description' => ['nullable', 'string', 'max:170'],
            ]
        ));
    }

    private function uniqueSlug(string $source, ?int $ignore = null): string
    {
        $base = Str::slug($source) ?: 'category';
        $slug = $base;
        $i = 2;
        while (Category::withTrashed()->where('restaurant_id', $this->restaurant()->id)->where('slug', $slug)->when($ignore, fn ($q) => $q->whereKeyNot($ignore))->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }

    private function present(Category $c): array
    {
        return $c->only(['id', 'slug', 'name', 'description', 'icon', 'sort', 'is_active', 'seo', 'image_path'])
            + ['image' => Media::image($c->image_path), 'products_count' => $c->products_count ?? null];
    }

    private function scope(Category $c): void
    {
        abort_unless($c->restaurant_id === $this->restaurant()->id, 404);
    }
}
