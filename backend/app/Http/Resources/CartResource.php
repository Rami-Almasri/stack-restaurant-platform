<?php

namespace App\Http\Resources;

use App\Models\Cart;
use App\Services\Ordering\CheckoutQuote;
use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Cart with server-priced lines. Prices shown here come from the same CheckoutCalculator that
 * places the order. Items that became invalid (ingredient sold out, option removed) stay in the
 * cart with `issues` so the customer can fix them instead of silently losing them.
 *
 * @property Cart $resource
 */
class CartResource extends JsonResource
{
    public function __construct(Cart $cart, private readonly ?CheckoutQuote $quote, private readonly array $savedLines = [])
    {
        parent::__construct($cart);
    }

    public function toArray(Request $request): array
    {
        $active = $this->resource->items->where('saved_for_later', false)->values();
        $saved = $this->resource->items->where('saved_for_later', true)->values();

        $lines = [];
        foreach ($active as $index => $item) {
            $priced = $this->quote?->lines[$index] ?? null;
            $lines[] = $this->line($item, $priced, $this->quote?->itemIssues[$index] ?? []);
        }

        return [
            'token' => $this->resource->token,
            'items' => $lines,
            'saved_for_later' => $saved->map(fn ($item, $i) => $this->line($item, $this->savedLines[$i] ?? null, []))->values(),
            'item_count' => (int) $active->sum('quantity'),
            'coupon_code' => $this->resource->coupon_code,
            'quote' => $this->quote?->toArray(),
            'has_issues' => (bool) ($this->quote?->itemIssues),
        ];
    }

    private function line($item, $priced, array $issues): array
    {
        $resolved = $priced?->item;
        $product = $item->product;

        return [
            'id' => $item->id,
            'product' => [
                'id' => $product->id,
                'slug' => $product->slug,
                'name' => $product->translate('name'),
                'image' => Media::image($product->image_path),
                'template' => $product->builder_template->value,
                'layout' => $product->builder_template->layout(),
                'is_customizable' => $product->is_customizable,
                'category_slug' => $product->category?->slug,
            ],
            'quantity' => $item->quantity,
            'configuration' => $item->configuration,
            'notes' => $item->notes,
            'unit_price' => $resolved?->unitPrice(),
            'line_total' => $resolved ? $resolved->unitPrice() * $item->quantity : null,
            'nutrition' => $resolved?->nutrition,
            'allergens' => $resolved?->allergens ?? [],
            'changes' => $resolved ? self::changes($resolved) : [],
            'layers' => $resolved?->layers ?? [],
            'slots' => $resolved ? array_map(fn ($s, $m) => ['name' => $m['name'], 'product' => $s->product->translate('name'), 'changes' => self::changes($s), 'layers' => $s->layers], $resolved->slots, $resolved->slotMeta) : [],
            'issues' => $issues,
        ];
    }

    /** Human summary: what differs from the default build (plus single-choice picks). */
    public static function changes(\App\Services\Builder\ResolvedItem $resolved): array
    {
        return array_values(array_map(fn ($l) => [
            'name' => $l['name'], 'quantity' => $l['quantity'], 'change' => $l['change'],
            'step' => $l['step'], 'price' => $l['total_price'],
        ], array_filter($resolved->lines, fn ($l) => in_array($l['change'], ['added', 'removed', 'extra', 'reduced', 'chosen'], true))));
    }
}
