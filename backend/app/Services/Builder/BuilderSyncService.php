<?php

namespace App\Services\Builder;

use App\Models\Ingredient;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionGroup;
use App\Models\ProductOptionRule;
use App\Models\ProductPreset;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Applies a complete builder definition (groups → options, rules, presets) to a product in one
 * transaction. The admin UI addresses options by `key` (existing id as string, or a temporary
 * client key for new options) so rules and presets can reference options created in the same
 * save. Old orders are unaffected because order items carry their own snapshot.
 */
class BuilderSyncService
{
    public function __construct(private readonly ConfigurationResolver $resolver) {}

    public function sync(Product $product, array $payload): Product
    {
        return DB::transaction(function () use ($product, $payload) {
            $keyToId = [];
            $keptGroups = [];
            $keptOptions = [];
            $validIngredients = Ingredient::where('restaurant_id', $product->restaurant_id)->pluck('id')->flip();

            foreach ($payload['groups'] as $gi => $g) {
                $group = isset($g['id']) ? $product->optionGroups()->whereKey($g['id'])->first() : null;
                $group ??= new ProductOptionGroup(['product_id' => $product->id]);
                $group->fill([
                    'product_id' => $product->id,
                    'name' => $g['name'],
                    'description' => $g['description'] ?? null,
                    'step' => $g['step'],
                    'selection' => $g['selection'],
                    'min_select' => $g['min_select'] ?? 0,
                    'max_select' => $g['selection'] === 'single' ? 1 : ($g['max_select'] ?? null),
                    'free_selections' => $g['free_selections'] ?? 0,
                    'sort' => $gi,
                ])->save();
                $keptGroups[] = $group->id;

                foreach ($g['options'] as $oi => $o) {
                    if (isset($o['ingredient_id']) && ! isset($validIngredients[$o['ingredient_id']])) {
                        throw ValidationException::withMessages(["groups.$gi.options.$oi.ingredient_id" => 'Unknown ingredient.']);
                    }
                    if (empty($o['ingredient_id']) && empty($o['name']['en'])) {
                        throw ValidationException::withMessages(["groups.$gi.options.$oi.name" => 'Choices without an ingredient need a name.']);
                    }
                    $option = isset($o['id']) ? ProductOption::where('product_id', $product->id)->whereKey($o['id'])->first() : null;
                    $option ??= new ProductOption;
                    $default = (bool) ($o['is_default'] ?? false);
                    $option->fill([
                        'product_id' => $product->id,
                        'group_id' => $group->id,
                        'ingredient_id' => $o['ingredient_id'] ?? null,
                        'name' => $o['name'] ?? null,
                        'price' => $o['price'] ?? null,
                        'calories' => $o['calories'] ?? null,
                        'is_default' => $default,
                        'default_quantity' => $default ? max(1, (int) ($o['default_quantity'] ?? 1)) : 0,
                        'min_quantity' => $o['min_quantity'] ?? 0,
                        'max_quantity' => max(1, (int) ($o['max_quantity'] ?? 1)),
                        'is_removable' => $o['is_removable'] ?? true,
                        'is_reorderable' => $o['is_reorderable'] ?? true,
                        'layer_order' => $o['layer_order'] ?? 0,
                        'portions_per_unit' => max(1, (int) ($o['portions_per_unit'] ?? 1)),
                        'visual_override' => $o['visual_override'] ?? null,
                        'is_active' => $o['is_active'] ?? true,
                        'sort' => $oi,
                    ])->save();
                    $keptOptions[] = $option->id;
                    $keyToId[(string) ($o['key'] ?? $option->id)] = $option->id;
                    $keyToId[(string) $option->id] = $option->id;
                }
            }

            // Remove what the admin deleted (cascade removes their rules).
            ProductOption::where('product_id', $product->id)->whereNotIn('id', $keptOptions)->delete();
            $product->optionGroups()->whereNotIn('id', $keptGroups)->delete();

            $resolve = function ($key, string $path) use ($keyToId) {
                if (! isset($keyToId[(string) $key])) {
                    throw ValidationException::withMessages([$path => 'Refers to an option that does not exist.']);
                }

                return $keyToId[(string) $key];
            };

            ProductOptionRule::where('product_id', $product->id)->delete();
            foreach ($payload['rules'] ?? [] as $ri => $r) {
                ProductOptionRule::create([
                    'product_id' => $product->id,
                    'type' => $r['type'],
                    'option_id' => $resolve($r['option_key'], "rules.$ri.option_key"),
                    'target_option_id' => $resolve($r['target_key'], "rules.$ri.target_key"),
                    'message' => $r['message'] ?? null,
                ]);
            }

            ProductPreset::where('product_id', $product->id)->delete();
            foreach ($payload['presets'] ?? [] as $pi => $p) {
                ProductPreset::create([
                    'product_id' => $product->id,
                    'name' => $p['name'],
                    'description' => $p['description'] ?? null,
                    'is_chef_pick' => $p['is_chef_pick'] ?? true,
                    'sort' => $pi,
                    'configuration' => [
                        'options' => array_map(fn ($o, $i) => ['id' => $resolve($o['key'], "presets.$pi.options.$i"), 'qty' => (int) $o['qty']], $p['options'], array_keys($p['options'])),
                        'layers' => array_map(fn ($k, $i) => $resolve($k, "presets.$pi.layers.$i"), $p['layers'] ?? [], array_keys($p['layers'] ?? [])),
                    ],
                ]);
            }

            $product->forceFill([
                'is_customizable' => $payload['is_customizable'] ?? $product->is_customizable,
                'config_version' => $product->config_version + 1,
            ])->save();

            // Chef builds must themselves be valid configurations; otherwise roll everything back.
            $fresh = $product->fresh(ProductLoader::BUILDER_RELATIONS);
            foreach ($fresh->presets as $pi => $preset) {
                $resolved = $this->resolver->resolve($fresh, $preset->configuration);
                if (! $resolved->isValid()) {
                    throw ValidationException::withMessages(["presets.$pi" => 'Chef build "'.$preset->translate('name').'" is not valid: '.$resolved->issues[0]['message']]);
                }
            }

            CatalogCache::bump();

            return $fresh;
        });
    }
}
