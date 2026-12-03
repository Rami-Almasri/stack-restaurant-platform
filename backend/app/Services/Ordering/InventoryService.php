<?php

namespace App\Services\Ordering;

use App\Enums\InventoryReason;
use App\Events\IngredientStockLow;
use App\Exceptions\DomainException;
use App\Models\Ingredient;
use App\Models\InventoryMovement;
use App\Models\Order;
use App\Models\User;
use App\Services\Builder\ResolvedItem;
use App\Services\Builder\CatalogCache;
use App\Services\Pricing\PricedLine;
use Illuminate\Support\Facades\DB;

/**
 * Portion-based inventory. Each product option consumes `portions_per_unit × quantity` portions
 * of its ingredient. Stock rows are locked (SELECT … FOR UPDATE) in id order inside the order
 * transaction, so two customers can't both buy the last portion and deadlocks are avoided.
 */
class InventoryService
{
    /**
     * @param  iterable<PricedLine>  $lines
     * @return array<int,int> ingredient_id => portions
     */
    public function requiredPortions(iterable $lines): array
    {
        $required = [];
        foreach ($lines as $line) {
            $this->collect($line->item, $line->quantity, $required);
        }
        ksort($required);

        return $required;
    }

    /** Must be called inside a DB transaction. */
    public function consume(Order $order, array $required): void
    {
        if ($required === []) {
            return;
        }

        $ingredients = Ingredient::whereIn('id', array_keys($required))
            ->where('track_stock', true)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $becameLow = [];
        foreach ($ingredients as $ingredient) {
            $need = $required[$ingredient->id];
            if (! $ingredient->is_available || $ingredient->stock_quantity < $need) {
                throw new DomainException(
                    __('checkout.out_of_stock', ['ingredient' => $ingredient->translate('name')]),
                    'out_of_stock', 409, ['ingredient_id' => $ingredient->id]
                );
            }
            $wasLow = $ingredient->isLowStock();
            $this->move($ingredient, -$need, InventoryReason::Order, $order->id, null, null);
            if (! $wasLow && $ingredient->isLowStock()) {
                $becameLow[] = $ingredient;
            }
        }

        if ($ingredients->isNotEmpty()) {
            CatalogCache::bump(); // availability shown in the builder may have changed
        }
        foreach ($becameLow as $ingredient) {
            IngredientStockLow::dispatch($ingredient);
        }
    }

    /** Return consumed stock when an order is cancelled/rejected. Idempotent per order. */
    public function release(Order $order): void
    {
        $query = InventoryMovement::where('order_id', $order->id);
        $consumed = $query
            ->selectRaw('ingredient_id, SUM('.$query->getQuery()->getGrammar()->wrap('change').') as net')
            ->groupBy('ingredient_id')
            ->pluck('net', 'ingredient_id');

        $toReturn = $consumed->filter(fn ($net) => (int) $net < 0);
        if ($toReturn->isEmpty()) {
            return;
        }

        $ingredients = Ingredient::whereIn('id', $toReturn->keys())->orderBy('id')->lockForUpdate()->get();
        foreach ($ingredients as $ingredient) {
            $this->move($ingredient, -(int) $toReturn[$ingredient->id], InventoryReason::Cancellation, $order->id, null, null);
        }
        CatalogCache::bump();
    }

    /** Manual stock change from the admin (restock / adjustment / waste). */
    public function adjust(Ingredient $ingredient, int $change, InventoryReason $reason, ?string $note, ?User $user): Ingredient
    {
        return DB::transaction(function () use ($ingredient, $change, $reason, $note, $user) {
            $locked = Ingredient::whereKey($ingredient->id)->lockForUpdate()->firstOrFail();
            $wasLow = $locked->isLowStock();
            $this->move($locked, $change, $reason, null, $user?->id, $note);
            CatalogCache::bump();
            if (! $wasLow && $locked->isLowStock()) {
                IngredientStockLow::dispatch($locked);
            }

            return $locked;
        });
    }

    private function move(Ingredient $ingredient, int $change, InventoryReason $reason, ?int $orderId, ?int $userId, ?string $note): void
    {
        $ingredient->stock_quantity = max(0, $ingredient->stock_quantity + $change);
        $ingredient->save();

        $movement = new InventoryMovement;
        $movement->forceFill([
            'ingredient_id' => $ingredient->id,
            'change' => $change,
            'balance_after' => $ingredient->stock_quantity,
            'reason' => $reason,
            'note' => $note,
            'order_id' => $orderId,
            'user_id' => $userId,
        ])->save();
    }

    private function collect(ResolvedItem $item, int $multiplier, array &$required): void
    {
        $optionsById = $item->product->optionGroups->flatMap->options->keyBy('id');
        foreach ($item->lines as $line) {
            if ($line['quantity'] > 0 && $line['ingredient_id']) {
                $portions = $line['quantity'] * ($optionsById[$line['option_id']]->portions_per_unit ?? 1) * $multiplier;
                $required[$line['ingredient_id']] = ($required[$line['ingredient_id']] ?? 0) + $portions;
            }
        }
        foreach ($item->slots as $slot) {
            $this->collect($slot, $multiplier, $required);
        }
    }
}
