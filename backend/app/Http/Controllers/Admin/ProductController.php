<?php

namespace App\Http\Controllers\Admin;

use App\Enums\BuilderTemplate;
use App\Http\Controllers\Controller;
use App\Http\Resources\BuilderResource;
use App\Models\Category;
use App\Models\Product;
use App\Services\Builder\BuilderSyncService;
use App\Services\Builder\CatalogCache;
use App\Services\Builder\ProductLoader;
use App\Services\Support\AuditLogger;
use App\Support\Media;
use App\Support\Validation\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ProductController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'q' => ['nullable', 'string', 'max:60'],
            'category_id' => ['nullable', 'integer'],
            'status' => ['nullable', 'in:active,inactive,scheduled'],
            'per_page' => ['nullable', 'integer', 'min:5', 'max:100'],
        ]);
        $page = Product::where('restaurant_id', $this->restaurant()->id)
            ->with('category')
            ->withCount('options')
            ->when($f['category_id'] ?? null, fn ($q, $v) => $q->where('category_id', $v))
            ->when(($f['status'] ?? null) === 'active', fn ($q) => $q->where('is_active', true))
            ->when(($f['status'] ?? null) === 'inactive', fn ($q) => $q->where('is_active', false))
            ->when(($f['status'] ?? null) === 'scheduled', fn ($q) => $q->where('published_at', '>', now()))
            ->when($f['q'] ?? null, fn ($q, $v) => $q->where(fn ($q) => $q->where('name->en', 'like', "%$v%")->orWhere('name->ar', 'like', "%$v%")->orWhere('slug', 'like', "%$v%")))
            ->orderBy('category_id')->orderBy('sort')
            ->paginate($f['per_page'] ?? 25);

        return $this->ok($page->getCollection()->map(fn ($p) => $this->present($p)), meta: [
            'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total(),
        ]);
    }

    public function show(Product $product): JsonResponse
    {
        $this->scope($product);
        $product->load(array_merge(ProductLoader::BUILDER_RELATIONS, ['category', 'recommendations:id']));

        return $this->ok($this->present($product) + [
            'builder' => $this->builderDefinition($product),
            'preview' => (new BuilderResource($product))->resolve(),
            'recommendation_ids' => $product->recommendations->pluck('id'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request, null);
        $product = DB::transaction(function () use ($data) {
            $product = new Product(collect($data)->except(['recommendation_ids'])->all());
            $product->restaurant_id = $this->restaurant()->id;
            $product->slug = $this->uniqueSlug($data['slug'] ?? $data['name']['en']);
            $product->save();
            $product->recommendations()->sync($this->recommendations($data['recommendation_ids'] ?? [], $product->id));

            return $product;
        });
        $this->audit->log('product.created', $product);
        CatalogCache::bump();

        return $this->ok($this->present($product->load('category')), 'Product created.', 201);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $this->scope($product);
        $data = $this->validated($request, $product);
        if (array_key_exists('base_price', $data) || array_key_exists('compare_at_price', $data)) {
            $this->authorize('pricing.manage');
        }
        if (isset($data['slug'])) {
            $data['slug'] = $this->uniqueSlug($data['slug'], $product->id);
        }
        $product->fill(collect($data)->except(['recommendation_ids'])->all());
        $changes = AuditLogger::diff($product);
        $product->save();
        if (array_key_exists('recommendation_ids', $data)) {
            $product->recommendations()->sync($this->recommendations($data['recommendation_ids'], $product->id));
        }
        if ($changes) {
            $this->audit->log('product.updated', $product, $changes);
        }
        CatalogCache::bump();

        return $this->show($product);
    }

    public function destroy(Product $product): JsonResponse
    {
        $this->scope($product);
        $product->delete(); // soft delete; order history keeps snapshots
        $this->audit->log('product.deleted', $product);
        CatalogCache::bump();

        return $this->ok(null, 'Product deleted.');
    }

    /** Bulk enable / disable / move category. */
    public function bulk(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['integer'],
            'action' => ['required', 'in:activate,deactivate,move,feature,unfeature'],
            'category_id' => ['required_if:action,move', 'nullable', 'integer'],
        ]);
        $query = Product::where('restaurant_id', $this->restaurant()->id)->whereIn('id', $data['ids']);
        $update = match ($data['action']) {
            'activate' => ['is_active' => true],
            'deactivate' => ['is_active' => false],
            'feature' => ['is_featured' => true],
            'unfeature' => ['is_featured' => false],
            'move' => ['category_id' => Category::where('restaurant_id', $this->restaurant()->id)->findOrFail($data['category_id'])->id],
        };
        $count = $query->update($update);
        $this->audit->log('product.bulk_'.$data['action'], null, ['ids' => [null, $data['ids']]], "$count products");
        CatalogCache::bump();

        return $this->ok(['updated' => $count], "$count products updated.");
    }

    /** Replace the product's builder definition (groups, options, layers, rules, presets). */
    public function syncBuilder(Request $request, Product $product, BuilderSyncService $sync): JsonResponse
    {
        $this->scope($product);
        $this->authorize('pricing.manage'); // option prices are part of the definition
        $payload = $request->validate(array_merge([
            'is_customizable' => ['sometimes', 'boolean'],
            'groups' => ['present', 'array', 'max:20'],
            'groups.*.id' => ['nullable', 'integer'],
            'groups.*.name' => ['required', 'array'], 'groups.*.name.en' => ['required', 'string', 'max:60'], 'groups.*.name.ar' => ['nullable', 'string', 'max:60'],
            'groups.*.description' => ['nullable', 'array'],
            'groups.*.step' => ['required', 'in:base,size,protein,cheese,toppings,sauce,extras,preparation,drink,side'],
            'groups.*.selection' => ['required', 'in:single,multiple'],
            'groups.*.min_select' => ['nullable', 'integer', 'min:0', 'max:50'],
            'groups.*.max_select' => ['nullable', 'integer', 'min:1', 'max:50'],
            'groups.*.free_selections' => ['nullable', 'integer', 'min:0', 'max:20'],
            'groups.*.options' => ['present', 'array', 'max:60'],
            'groups.*.options.*.id' => ['nullable', 'integer'],
            'groups.*.options.*.key' => ['nullable', 'string', 'max:40'],
            'groups.*.options.*.ingredient_id' => ['nullable', 'integer'],
            'groups.*.options.*.name' => ['nullable', 'array'],
            'groups.*.options.*.name.en' => ['nullable', 'string', 'max:60'],
            'groups.*.options.*.name.ar' => ['nullable', 'string', 'max:60'],
            'groups.*.options.*.price' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'groups.*.options.*.calories' => ['nullable', 'integer', 'min:0', 'max:5000'],
            'groups.*.options.*.is_default' => ['boolean'],
            'groups.*.options.*.default_quantity' => ['nullable', 'integer', 'min:0', 'max:20'],
            'groups.*.options.*.min_quantity' => ['nullable', 'integer', 'min:0', 'max:20'],
            'groups.*.options.*.max_quantity' => ['nullable', 'integer', 'min:1', 'max:20'],
            'groups.*.options.*.is_removable' => ['boolean'],
            'groups.*.options.*.is_reorderable' => ['boolean'],
            'groups.*.options.*.layer_order' => ['nullable', 'integer', 'min:0', 'max:500'],
            'groups.*.options.*.portions_per_unit' => ['nullable', 'integer', 'min:1', 'max:20'],
            'groups.*.options.*.is_active' => ['boolean'],
            'rules' => ['nullable', 'array', 'max:100'],
            'rules.*.type' => ['required', 'in:excludes,requires'],
            'rules.*.option_key' => ['required'],
            'rules.*.target_key' => ['required', 'different:rules.*.option_key'],
            'rules.*.message' => ['nullable', 'array'],
            'presets' => ['nullable', 'array', 'max:10'],
            'presets.*.name' => ['required', 'array'], 'presets.*.name.en' => ['required', 'string', 'max:60'],
            'presets.*.description' => ['nullable', 'array'],
            'presets.*.is_chef_pick' => ['boolean'],
            'presets.*.options' => ['required', 'array'],
            'presets.*.options.*.key' => ['required'],
            'presets.*.options.*.qty' => ['required', 'integer', 'min:0', 'max:20'],
            'presets.*.layers' => ['nullable', 'array'],
        ], Rules::visual('groups.*.options.*.visual_override')));

        $before = $this->builderDefinition($product->load(ProductLoader::BUILDER_RELATIONS));
        $product = $sync->sync($product, $payload);

        $this->audit->log('product.builder_updated', $product, ['builder' => [count($before['groups']).' groups', count($payload['groups']).' groups']]);

        return $this->show($product);
    }

    private function builderDefinition(Product $product): array
    {
        return [
            'groups' => $product->optionGroups->map(fn ($g) => [
                'id' => $g->id, 'name' => $g->name, 'description' => $g->description, 'step' => $g->step, 'selection' => $g->selection->value,
                'min_select' => $g->min_select, 'max_select' => $g->max_select, 'free_selections' => $g->free_selections,
                'options' => $g->options->map(fn ($o) => [
                    'id' => $o->id, 'key' => (string) $o->id, 'ingredient_id' => $o->ingredient_id, 'name' => $o->name, 'price' => $o->price,
                    'calories' => $o->calories, 'is_default' => $o->is_default, 'default_quantity' => $o->default_quantity,
                    'min_quantity' => $o->min_quantity, 'max_quantity' => $o->max_quantity, 'is_removable' => $o->is_removable,
                    'is_reorderable' => $o->is_reorderable, 'layer_order' => $o->layer_order, 'portions_per_unit' => $o->portions_per_unit,
                    'visual_override' => $o->visual_override, 'is_active' => $o->is_active,
                ])->values(),
            ])->values(),
            'rules' => $product->rules->map(fn ($r) => ['type' => $r->type, 'option_key' => (string) $r->option_id, 'target_key' => (string) $r->target_option_id, 'message' => $r->message])->values(),
            'presets' => $product->presets->map(fn ($p) => [
                'name' => $p->name, 'description' => $p->description, 'is_chef_pick' => $p->is_chef_pick,
                'options' => array_map(fn ($o) => ['key' => (string) $o['id'], 'qty' => $o['qty']], $p->configuration['options'] ?? []),
                'layers' => array_map('strval', $p->configuration['layers'] ?? []),
            ])->values(),
        ];
    }

    private function validated(Request $request, ?Product $existing): array
    {
        $req = $existing ? 'sometimes' : 'required';
        $restaurantId = $this->restaurant()->id;

        return $request->validate(array_merge(
            Rules::translatable('name', ! $existing, 120),
            Rules::translatable('description', false, 2000),
            Rules::translatable('short_description', false, 200),
            Rules::imagePath('image_path'),
            [
                'name' => [$req, 'array'],
                'slug' => ['nullable', 'string', 'max:120', 'regex:/^[a-z0-9-]+$/'],
                'category_id' => [$req, 'integer', Rule::exists('categories', 'id')->where('restaurant_id', $restaurantId)],
                'type' => ['sometimes', 'in:item,combo'],
                'builder_template' => ['sometimes', Rule::enum(BuilderTemplate::class)],
                'base_price' => [$req, 'integer', 'min:0', 'max:10000000'],
                'compare_at_price' => ['nullable', 'integer', 'min:0', 'max:10000000'],
                'base_calories' => ['sometimes', 'integer', 'min:0', 'max:10000'],
                'prep_time_minutes' => ['sometimes', 'integer', 'min:1', 'max:240'],
                'is_customizable' => ['sometimes', 'boolean'],
                'is_active' => ['sometimes', 'boolean'],
                'is_featured' => ['sometimes', 'boolean'],
                'is_popular' => ['sometimes', 'boolean'],
                'is_new' => ['sometimes', 'boolean'],
                'dietary' => ['sometimes', 'nullable', 'array'], 'dietary.*' => ['in:vegetarian,vegan,halal,spicy,gluten_free'],
                'published_at' => ['nullable', 'date'],
                'unpublished_at' => ['nullable', 'date', 'after:published_at'],
                'available_from' => ['nullable', 'date_format:H:i'],
                'available_until' => ['nullable', 'date_format:H:i'],
                'available_days' => ['nullable', 'array'], 'available_days.*' => ['integer', 'between:0,6'],
                'seo' => ['nullable', 'array'], 'seo.title' => ['nullable', 'string', 'max:70'], 'seo.description' => ['nullable', 'string', 'max:170'],
                'sort' => ['sometimes', 'integer', 'min:0'],
                'recommendation_ids' => ['sometimes', 'array', 'max:12'], 'recommendation_ids.*' => ['integer'],
            ]
        ));
    }

    private function recommendations(array $ids, int $self): array
    {
        $valid = Product::where('restaurant_id', $this->restaurant()->id)->whereIn('id', $ids)->whereKeyNot($self)->pluck('id')->all();
        $sync = [];
        foreach (array_values(array_intersect($ids, $valid)) as $i => $id) {
            $sync[$id] = ['sort' => $i];
        }

        return $sync;
    }

    private function uniqueSlug(string $source, ?int $ignore = null): string
    {
        $base = Str::slug($source) ?: 'product';
        $slug = $base;
        $i = 2;
        while (Product::withTrashed()->where('restaurant_id', $this->restaurant()->id)->where('slug', $slug)->when($ignore, fn ($q) => $q->whereKeyNot($ignore))->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }

    private function present(Product $p): array
    {
        return $p->only([
            'id', 'slug', 'name', 'description', 'short_description', 'type', 'base_price', 'compare_at_price', 'base_calories',
            'prep_time_minutes', 'is_customizable', 'is_active', 'is_featured', 'is_popular', 'is_new', 'dietary', 'available_from',
            'available_until', 'available_days', 'seo', 'sort', 'category_id', 'image_path', 'config_version', 'rating_avg', 'rating_count',
        ]) + [
            'builder_template' => $p->builder_template->value,
            'published_at' => $p->published_at?->toIso8601String(),
            'unpublished_at' => $p->unpublished_at?->toIso8601String(),
            'image' => Media::image($p->image_path),
            'category' => $p->relationLoaded('category') ? $p->category?->translate('name') : null,
            'options_count' => $p->options_count ?? null,
        ];
    }

    private function scope(Product $p): void
    {
        abort_unless($p->restaurant_id === $this->restaurant()->id, 404);
    }
}
