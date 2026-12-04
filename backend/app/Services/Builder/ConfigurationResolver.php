<?php

namespace App\Services\Builder;

use App\Enums\OptionSelection;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionGroup;
use App\Models\ProductOptionRule;

/**
 * The authoritative Food Composition Engine (server side).
 *
 * Configuration format (shared with the React builder, see BUILDER.md):
 *   {
 *     "options": [{"id": 12, "qty": 2}, …],  // full state; an option that is absent has qty 0
 *     "layers":  [3, 12, 7, …],               // optional visual order bottom→top (option ids)
 *     "slots":   [{"slot_id": 1, "product_id": 9, "configuration": {…}}]   // combos only
 *   }
 *
 * The resolver never trusts prices or names from the client: it only reads option ids and
 * quantities, then derives everything else from the database.
 */
class ConfigurationResolver
{
    private const MAX_COMBO_DEPTH = 1;

    public function __construct(private readonly ProductLoader $loader) {}

    /** The configuration a customer starts from (all defaults). */
    public function defaultConfiguration(Product $product): array
    {
        $this->loader->load($product);

        $options = [];
        foreach ($product->optionGroups as $group) {
            foreach ($group->options as $option) {
                if ($option->is_active && $option->is_default && $option->default_quantity > 0) {
                    $options[] = ['id' => $option->id, 'qty' => $option->default_quantity];
                }
            }
        }

        $config = ['options' => $options];
        if ($product->isCombo()) {
            $config['slots'] = $product->comboSlots->map(function ($slot) {
                $choice = $slot->choices->firstWhere('is_default', true) ?? $slot->choices->first();

                return $choice ? [
                    'slot_id' => $slot->id,
                    'product_id' => $choice->product_id,
                    'configuration' => $this->defaultConfiguration($choice->product),
                ] : null;
            })->filter()->values()->all();
        }

        return $config;
    }

    /**
     * @param  int  $itemQuantity  how many of this item are ordered (stock check multiplies portions)
     */
    public function resolve(Product $product, ?array $configuration, int $itemQuantity = 1, int $depth = 0): ResolvedItem
    {
        $this->loader->load($product);
        $configuration ??= $this->defaultConfiguration($product);
        $issues = [];

        if (! $product->is_active || $product->trashed()) {
            $issues[] = $this->issue('product_unavailable', __('builder.product_unavailable', ['product' => $product->translate('name')]));
        }

        /** @var array<int, ProductOption> $optionsById */
        $optionsById = [];
        /** @var array<int, ProductOptionGroup> $groupsById */
        $groupsById = [];
        foreach ($product->optionGroups as $group) {
            $groupsById[$group->id] = $group;
            foreach ($group->options as $option) {
                $optionsById[$option->id] = $option;
            }
        }

        $quantities = $this->parseQuantities($configuration['options'] ?? [], $optionsById, $issues);

        // ── Per-option validation + line building ───────────────────────────────────────
        $lines = [];
        foreach ($optionsById as $id => $option) {
            $qty = $quantities[$id] ?? 0;
            $group = $groupsById[$option->group_id];
            $name = $option->displayName();

            if ($qty > 0 && ! $option->is_active) {
                $issues[] = $this->issue('option_unavailable', __('builder.option_unavailable', ['option' => $name]), $id);
            }
            if ($qty > $option->max_quantity) {
                $issues[] = $this->issue('quantity_too_high', __('builder.quantity_too_high', ['option' => $name, 'max' => $option->max_quantity]), $id);
            }
            $mustKeep = $option->is_active && (! $option->is_removable || $option->min_quantity > 0);
            if ($mustKeep && $qty < max(1, $option->min_quantity)) {
                $issues[] = $this->issue('option_required', __('builder.option_required', ['option' => $name]), $id);
            }

            $ingredient = $option->ingredient;
            if ($qty > 0 && $ingredient) {
                $portions = $qty * $option->portions_per_unit * max(1, $itemQuantity);
                if ($ingredient->trashed() || ! $ingredient->isInStock($portions)) {
                    $issues[] = $this->issue('ingredient_unavailable', __('builder.ingredient_unavailable', ['ingredient' => $ingredient->translate('name')]), $id);
                }
            }

            $included = $option->is_active ? $option->includedQuantity() : 0;
            $charged = max(0, $qty - $included);
            $unit = $option->effectivePrice();

            $lines[] = [
                'option_id' => $id,
                'ingredient_id' => $option->ingredient_id,
                'group_id' => $group->id,
                'step' => $group->step,
                'name' => $name,
                'quantity' => $qty,
                'default_quantity' => $option->is_default ? $option->default_quantity : 0,
                'included_quantity' => $included,
                'charged_quantity' => $charged,
                'unit_price' => $unit,
                'total_price' => $charged * $unit,
                'calories' => $qty * $option->effectiveCalories(),
                'change' => $this->classifyChange($qty, $included, $group->selection),
            ];
        }

        // ── Group rules (min/max selections, single choice, free selections) ───────────
        foreach ($groupsById as $group) {
            $groupLines = array_filter($lines, fn ($l) => $l['group_id'] === $group->id);
            $selected = count(array_filter($groupLines, fn ($l) => $l['quantity'] > 0));
            $gName = $group->translate('name');

            if ($selected < $group->min_select) {
                $issues[] = $this->issue('group_min', $group->min_select === 1 && $group->selection === OptionSelection::Single
                    ? __('builder.group_choose_one', ['group' => $gName])
                    : __('builder.group_min', ['group' => $gName, 'min' => $group->min_select]));
            }
            $max = $group->selection === OptionSelection::Single ? 1 : $group->max_select;
            if ($max !== null && $selected > $max) {
                $issues[] = $this->issue('group_max', __('builder.group_max', ['group' => $gName, 'max' => $max]));
            }
            if ($group->selection === OptionSelection::Single) {
                foreach ($groupLines as $l) {
                    if ($l['quantity'] > 1) {
                        $issues[] = $this->issue('quantity_too_high', __('builder.quantity_too_high', ['option' => $l['name'], 'max' => 1]), $l['option_id']);
                    }
                }
            }

            // In a pick-one step, a default that was swapped for another choice is "replaced",
            // not "removed" (kitchen tickets show the new choice; analytics don't count it as removal).
            if ($group->selection === OptionSelection::Single && array_filter($groupLines, fn ($l) => $l['change'] === 'chosen')) {
                foreach ($lines as $i => $l) {
                    if ($l['group_id'] === $group->id && $l['change'] === 'removed') {
                        $lines[$i]['change'] = 'replaced';
                    }
                }
            }

            if ($group->free_selections > 0) {
                $lines = $this->applyFreeSelections($lines, $group->id, $group->free_selections);
            }
        }

        // ── Cross-option rules ───────────────────────────────────────────────────────────
        foreach ($product->rules as $rule) {
            $a = $quantities[$rule->option_id] ?? 0;
            $b = $quantities[$rule->target_option_id] ?? 0;
            $aName = isset($optionsById[$rule->option_id]) ? $optionsById[$rule->option_id]->displayName() : '';
            $bName = isset($optionsById[$rule->target_option_id]) ? $optionsById[$rule->target_option_id]->displayName() : '';

            if ($rule->type === ProductOptionRule::EXCLUDES && $a > 0 && $b > 0) {
                $issues[] = $this->issue('rule_excludes', $rule->translate('message') ?? __('builder.rule_excludes', ['a' => $aName, 'b' => $bName]), $rule->option_id);
            }
            if ($rule->type === ProductOptionRule::REQUIRES && $a > 0 && $b === 0) {
                $issues[] = $this->issue('rule_requires', $rule->translate('message') ?? __('builder.rule_requires', ['a' => $aName, 'b' => $bName]), $rule->option_id);
            }
        }

        // ── Visual layers ────────────────────────────────────────────────────────────────
        [$layers, $layerOrder] = $this->resolveLayers($optionsById, $quantities, $configuration['layers'] ?? null, $issues);

        // ── Combo slots ─────────────────────────────────────────────────────────────────
        $slots = [];
        $slotMeta = [];
        $normalizedSlots = [];
        $slotPrice = 0;
        if ($product->isCombo()) {
            if ($depth >= self::MAX_COMBO_DEPTH) {
                $issues[] = $this->issue('invalid_configuration', __('builder.invalid_configuration'));
            } else {
                [$slots, $slotMeta, $normalizedSlots, $slotPrice] = $this->resolveSlots($product, $configuration['slots'] ?? [], $itemQuantity, $depth, $issues);
            }
        }

        $optionsPrice = array_sum(array_column($lines, 'total_price')) + $slotPrice;

        $nutrition = $this->nutrition($product, $optionsById, $quantities, $slots);
        $allergens = $this->allergens($optionsById, $quantities, $slots);

        $normalized = [
            'options' => collect($quantities)->filter(fn ($q) => $q > 0)->map(fn ($q, $id) => ['id' => (int) $id, 'qty' => $q])->sortBy('id')->values()->all(),
            'layers' => $layerOrder,
        ];
        if ($product->isCombo()) {
            $normalized['slots'] = $normalizedSlots;
        }

        return new ResolvedItem(
            product: $product,
            basePrice: $product->base_price,
            optionsPrice: $optionsPrice,
            lines: $lines,
            layers: $layers,
            slots: $slots,
            issues: $this->uniqueIssues($issues),
            nutrition: $nutrition,
            allergens: $allergens,
            normalizedConfiguration: $normalized,
            slotMeta: $slotMeta,
        );
    }

    /** Resolve and throw if invalid. */
    public function resolveOrFail(Product $product, ?array $configuration, int $itemQuantity = 1): ResolvedItem
    {
        $resolved = $this->resolve($product, $configuration, $itemQuantity);
        if (! $resolved->isValid()) {
            throw new \App\Exceptions\ConfigurationException($resolved->issues);
        }

        return $resolved;
    }

    // ────────────────────────────────────────────────────────────────────────────────────

    /** @return array<int,int> option_id => qty */
    private function parseQuantities(mixed $raw, array $optionsById, array &$issues): array
    {
        $quantities = [];
        if (! is_array($raw)) {
            $issues[] = $this->issue('invalid_configuration', __('builder.invalid_configuration'));

            return [];
        }
        foreach ($raw as $entry) {
            $id = is_array($entry) ? filter_var($entry['id'] ?? null, FILTER_VALIDATE_INT) : false;
            $qty = is_array($entry) ? filter_var($entry['qty'] ?? 1, FILTER_VALIDATE_INT) : false;
            if ($id === false || $qty === false || $qty < 0) {
                $issues[] = $this->issue('invalid_configuration', __('builder.invalid_configuration'));

                continue;
            }
            if (! isset($optionsById[$id])) {
                $issues[] = $this->issue('option_unknown', __('builder.option_unknown'), $id);

                continue;
            }
            if (isset($quantities[$id])) {
                $issues[] = $this->issue('invalid_configuration', __('builder.invalid_configuration'), $id);

                continue;
            }
            $quantities[$id] = $qty;
        }

        return $quantities;
    }

    private function classifyChange(int $qty, int $included, OptionSelection $selection): string
    {
        return match (true) {
            $qty === 0 && $included > 0 => 'removed',
            $qty === 0 => 'none',
            $included === 0 => $selection === OptionSelection::Single ? 'chosen' : 'added',
            $qty > $included => 'extra',
            $qty < $included => 'reduced',
            default => 'default',
        };
    }

    /** The cheapest N charged units in a group are free (e.g. "first 2 sauces free"). */
    private function applyFreeSelections(array $lines, int $groupId, int $free): array
    {
        $units = [];
        foreach ($lines as $i => $l) {
            if ($l['group_id'] === $groupId) {
                for ($u = 0; $u < $l['charged_quantity']; $u++) {
                    $units[] = [$i, $l['unit_price']];
                }
            }
        }
        usort($units, fn ($x, $y) => $x[1] <=> $y[1] ?: $x[0] <=> $y[0]);
        foreach (array_slice($units, 0, $free) as [$i, $price]) {
            $lines[$i]['total_price'] -= $price;
        }

        return $lines;
    }

    /**
     * @return array{0: list<array<string,mixed>>, 1: list<int>}
     */
    private function resolveLayers(array $optionsById, array $quantities, mixed $requested, array &$issues): array
    {
        $layered = array_filter(
            $optionsById,
            fn (ProductOption $o) => ($quantities[$o->id] ?? 0) > 0 && $o->ingredient_id !== null && ! empty($o->ingredient?->visual)
        );
        uasort($layered, fn ($a, $b) => [$a->layer_order, $a->sort, $a->id] <=> [$b->layer_order, $b->sort, $b->id]);
        $defaultOrder = array_map('intval', array_keys($layered));
        $order = $defaultOrder;

        if (is_array($requested) && $requested !== []) {
            $req = array_map('intval', array_values($requested));
            // Only selected layered options matter; ignore ids of options that are now qty 0.
            $req = array_values(array_filter($req, fn ($id) => in_array($id, $defaultOrder, true)));
            $missing = array_diff($defaultOrder, $req);
            $valid = count($req) === count(array_unique($req));

            if ($valid) {
                // Missing layers (e.g. just added) go to their default slot.
                foreach ($missing as $id) {
                    $req = $this->insertAtDefault($req, $id, $defaultOrder);
                }
                // Fixed layers (buns, base) must stay where the restaurant put them.
                foreach ($defaultOrder as $index => $id) {
                    if (! $layered[$id]->is_reorderable && $req[$index] !== $id) {
                        $valid = false;
                        break;
                    }
                }
            }

            if ($valid) {
                $order = $req;
            } else {
                $issues[] = $this->issue('layer_order_invalid', __('builder.layer_order_invalid'));
            }
        }

        $layers = [];
        foreach ($order as $position => $id) {
            $o = $layered[$id];
            $ing = $o->ingredient;
            $layers[] = [
                'option_id' => $id,
                'ingredient_id' => $ing->id,
                'name' => $o->displayName(),
                'kind' => $ing->kind,
                'quantity' => $quantities[$id],
                'position' => $position,
                'visual' => array_merge($ing->visual ?? [], $o->visual_override ?? []),
                'animation' => $ing->animation,
            ];
        }

        return [$layers, $order];
    }

    private function insertAtDefault(array $order, int $id, array $defaultOrder): array
    {
        $defaultIndex = array_search($id, $defaultOrder, true);
        // Insert after the closest preceding default neighbour that is present.
        for ($i = $defaultIndex - 1; $i >= 0; $i--) {
            $pos = array_search($defaultOrder[$i], $order, true);
            if ($pos !== false) {
                array_splice($order, $pos + 1, 0, [$id]);

                return $order;
            }
        }
        array_unshift($order, $id);

        return $order;
    }

    private function resolveSlots(Product $combo, mixed $requested, int $itemQuantity, int $depth, array &$issues): array
    {
        $requested = is_array($requested) ? collect($requested)->keyBy(fn ($s) => (int) ($s['slot_id'] ?? 0)) : collect();
        $slots = $meta = $normalized = [];
        $price = 0;

        foreach ($combo->comboSlots as $slot) {
            $entry = $requested->get($slot->id);
            $choice = $entry
                ? $slot->choices->firstWhere('product_id', (int) ($entry['product_id'] ?? 0))
                : ($slot->choices->firstWhere('is_default', true) ?? $slot->choices->first());

            if (! $choice) {
                $issues[] = $this->issue('slot_invalid', __('builder.slot_invalid', ['slot' => $slot->translate('name')]));

                continue;
            }

            $resolved = $this->resolve($choice->product, $entry['configuration'] ?? null, $itemQuantity, $depth + 1);
            foreach ($resolved->issues as $issue) {
                $issues[] = $issue;
            }

            $slots[] = $resolved;
            $meta[] = ['id' => $slot->id, 'name' => $slot->translate('name'), 'extra_price' => $choice->extra_price];
            $normalized[] = ['slot_id' => $slot->id, 'product_id' => $choice->product_id, 'configuration' => $resolved->normalizedConfiguration];
            $price += $choice->extra_price + $resolved->optionsPrice;
        }

        return [$slots, $meta, $normalized, $price];
    }

    private function nutrition(Product $product, array $optionsById, array $quantities, array $slots): array
    {
        $n = ['calories' => $product->base_calories, 'protein_g' => 0.0, 'carbs_g' => 0.0, 'fat_g' => 0.0];
        foreach ($quantities as $id => $qty) {
            $o = $optionsById[$id];
            $n['calories'] += $qty * $o->effectiveCalories();
            if ($o->ingredient) {
                $n['protein_g'] += $qty * $o->ingredient->protein_g;
                $n['carbs_g'] += $qty * $o->ingredient->carbs_g;
                $n['fat_g'] += $qty * $o->ingredient->fat_g;
            }
        }
        foreach ($slots as $s) {
            foreach ($n as $k => $_) {
                $n[$k] += $s->nutrition[$k];
            }
        }

        return [
            'calories' => (int) $n['calories'],
            'protein_g' => round($n['protein_g'], 1),
            'carbs_g' => round($n['carbs_g'], 1),
            'fat_g' => round($n['fat_g'], 1),
        ];
    }

    /** @return list<string> allergen codes present in the selected ingredients */
    private function allergens(array $optionsById, array $quantities, array $slots): array
    {
        $codes = [];
        foreach ($quantities as $id => $qty) {
            if ($qty > 0 && ($ing = $optionsById[$id]->ingredient)) {
                foreach ($ing->allergens as $a) {
                    $codes[$a->code] = true;
                }
            }
        }
        foreach ($slots as $s) {
            foreach ($s->allergens as $c) {
                $codes[$c] = true;
            }
        }
        $list = array_keys($codes);
        sort($list);

        return $list;
    }

    private function issue(string $code, string $message, ?int $optionId = null): array
    {
        return ['code' => $code, 'message' => $message, 'option_id' => $optionId];
    }

    private function uniqueIssues(array $issues): array
    {
        $seen = [];

        return array_values(array_filter($issues, function ($i) use (&$seen) {
            $key = $i['code'].'|'.$i['message'].'|'.($i['option_id'] ?? '');

            return isset($seen[$key]) ? false : ($seen[$key] = true);
        }));
    }
}
