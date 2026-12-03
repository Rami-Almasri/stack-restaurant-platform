<?php

namespace App\Http\Controllers\Admin;

use App\Enums\InventoryReason;
use App\Http\Controllers\Controller;
use App\Models\Allergen;
use App\Models\Ingredient;
use App\Services\Builder\CatalogCache;
use App\Services\Ordering\InventoryService;
use App\Services\Support\AuditLogger;
use App\Support\Media;
use App\Support\Validation\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class IngredientController extends Controller
{
    public const KINDS = ['bread', 'protein', 'cheese', 'vegetable', 'sauce', 'extra', 'base', 'topping', 'drink', 'side'];

    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate(['q' => ['nullable', 'string', 'max:60'], 'kind' => ['nullable', Rule::in(self::KINDS)], 'stock' => ['nullable', 'in:low,out']]);
        $items = Ingredient::where('restaurant_id', $this->restaurant()->id)
            ->with('allergens')
            ->when($f['kind'] ?? null, fn ($q, $v) => $q->where('kind', $v))
            ->when(($f['stock'] ?? null) === 'low', fn ($q) => $q->where('track_stock', true)->whereColumn('stock_quantity', '<=', 'low_stock_threshold'))
            ->when(($f['stock'] ?? null) === 'out', fn ($q) => $q->where(fn ($q) => $q->where('is_available', false)->orWhere(fn ($q) => $q->where('track_stock', true)->where('stock_quantity', '<=', 0))))
            ->when($f['q'] ?? null, fn ($q, $v) => $q->where(fn ($q) => $q->where('name->en', 'like', "%$v%")->orWhere('name->ar', 'like', "%$v%")->orWhere('slug', 'like', "%$v%")))
            ->orderBy('kind')->orderBy('id')->get();

        return $this->ok([
            'items' => $items->map(fn ($i) => $this->present($i)),
            'allergens' => Allergen::orderBy('id')->get()->map(fn ($a) => ['id' => $a->id, 'code' => $a->code, 'name' => $a->translate('name')]),
            'kinds' => self::KINDS,
            'shapes' => Rules::SHAPES,
            'animations' => Rules::ANIMATIONS,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('catalog.manage');
        $data = $this->validated($request, null);
        $ingredient = new Ingredient(collect($data)->except(['allergen_ids', 'initial_stock'])->all());
        $ingredient->restaurant_id = $this->restaurant()->id;
        $ingredient->slug = $this->uniqueSlug($data['name']['en']);
        $ingredient->save();
        $ingredient->allergens()->sync($data['allergen_ids'] ?? []);
        if (! empty($data['initial_stock'])) {
            app(InventoryService::class)->adjust($ingredient, (int) $data['initial_stock'], InventoryReason::Restock, 'Initial stock', $request->user());
        }
        $this->audit->log('ingredient.created', $ingredient);
        CatalogCache::bump();

        return $this->ok($this->present($ingredient->fresh('allergens')), 'Ingredient created.', 201);
    }

    public function update(Request $request, Ingredient $ingredient): JsonResponse
    {
        $this->scope($ingredient);
        $data = $this->validated($request, $ingredient);
        // Kitchen staff may only toggle availability; prices/visuals need catalog rights.
        $onlyAvailability = array_keys($data) === ['is_available'];
        $this->authorize($onlyAvailability ? 'inventory.manage' : 'catalog.manage');
        if (array_key_exists('price', $data)) {
            $this->authorize('pricing.manage');
        }

        $ingredient->fill(collect($data)->except(['allergen_ids', 'initial_stock'])->all());
        $changes = AuditLogger::diff($ingredient);
        $ingredient->save();
        if (array_key_exists('allergen_ids', $data)) {
            $before = $ingredient->allergens()->pluck('allergens.id')->all();
            $ingredient->allergens()->sync($data['allergen_ids']);
            if ($before != $data['allergen_ids']) {
                $changes['allergens'] = [$before, $data['allergen_ids']];
            }
        }
        if ($changes) {
            $this->audit->log('ingredient.updated', $ingredient, $changes);
        }
        CatalogCache::bump();

        return $this->ok($this->present($ingredient->fresh('allergens')));
    }

    public function destroy(Ingredient $ingredient): JsonResponse
    {
        $this->authorize('catalog.manage');
        $this->scope($ingredient);
        $ingredient->delete(); // soft delete: historical orders keep their snapshot
        $this->audit->log('ingredient.deleted', $ingredient);
        CatalogCache::bump();

        return $this->ok(null, 'Ingredient removed.');
    }

    public function adjustStock(Request $request, Ingredient $ingredient, InventoryService $inventory): JsonResponse
    {
        $this->authorize('inventory.manage');
        $this->scope($ingredient);
        $data = $request->validate([
            'mode' => ['required', 'in:add,remove,set'],
            'quantity' => ['required', 'integer', 'min:0', 'max:100000'],
            'reason' => ['required', Rule::in([InventoryReason::Restock->value, InventoryReason::Adjustment->value, InventoryReason::Waste->value])],
            'note' => ['nullable', 'string', 'max:255'],
        ]);
        $change = match ($data['mode']) {
            'add' => $data['quantity'],
            'remove' => -$data['quantity'],
            'set' => $data['quantity'] - $ingredient->stock_quantity,
        };
        if ($ingredient->track_stock === false) {
            $ingredient->forceFill(['track_stock' => true])->save();
        }
        $updated = $inventory->adjust($ingredient, $change, InventoryReason::from($data['reason']), $data['note'] ?? null, $request->user());
        $this->audit->log('inventory.adjusted', $ingredient, ['stock_quantity' => [$ingredient->stock_quantity, $updated->stock_quantity]]);

        return $this->ok($this->present($updated->load('allergens')), 'Stock updated.');
    }

    public function movements(Ingredient $ingredient): JsonResponse
    {
        $this->scope($ingredient);
        $rows = $ingredient->movements()->with('user:id,name')->limit(100)->get();

        return $this->ok($rows->map(fn ($m) => [
            'id' => $m->id, 'change' => $m->change, 'balance_after' => $m->balance_after, 'reason' => $m->reason->value,
            'note' => $m->note, 'order_id' => $m->order_id, 'user' => $m->user?->name, 'at' => $m->created_at->toIso8601String(),
        ]));
    }

    private function validated(Request $request, ?Ingredient $existing): array
    {
        $req = $existing ? 'sometimes' : 'required';

        return $request->validate(array_merge(
            Rules::translatable('name', ! $existing, 80),
            Rules::translatable('description', false, 300),
            Rules::visual(),
            Rules::animation(),
            Rules::imagePath('image_path'),
            [
                'name' => [$req, 'array'],
                'kind' => [$req, Rule::in(self::KINDS)],
                'price' => [$req, 'integer', 'min:0', 'max:1000000'],
                'calories' => ['sometimes', 'integer', 'min:0', 'max:5000'],
                'protein_g' => ['sometimes', 'numeric', 'min:0', 'max:500'],
                'carbs_g' => ['sometimes', 'numeric', 'min:0', 'max:500'],
                'fat_g' => ['sometimes', 'numeric', 'min:0', 'max:500'],
                'dietary' => ['sometimes', 'nullable', 'array'], 'dietary.*' => ['in:vegetarian,vegan,halal,spicy,gluten_free'],
                'is_available' => ['sometimes', 'boolean'],
                'track_stock' => ['sometimes', 'boolean'],
                'low_stock_threshold' => ['sometimes', 'integer', 'min:0', 'max:100000'],
                'initial_stock' => ['sometimes', 'integer', 'min:0', 'max:100000'],
                'allergen_ids' => ['sometimes', 'array'], 'allergen_ids.*' => ['integer', 'exists:allergens,id'],
            ]
        ));
    }

    private function uniqueSlug(string $source): string
    {
        $base = Str::slug($source) ?: 'ingredient';
        $slug = $base;
        $i = 2;
        while (Ingredient::withTrashed()->where('restaurant_id', $this->restaurant()->id)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }

    private function present(Ingredient $i): array
    {
        return $i->only(['id', 'slug', 'name', 'description', 'kind', 'price', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'visual', 'animation',
            'dietary', 'is_available', 'track_stock', 'stock_quantity', 'low_stock_threshold', 'image_path'])
            + ['image' => Media::image($i->image_path), 'low_stock' => $i->isLowStock(), 'allergen_ids' => $i->allergens->pluck('id')->values()];
    }

    private function scope(Ingredient $i): void
    {
        abort_unless($i->restaurant_id === $this->restaurant()->id, 404);
    }
}
