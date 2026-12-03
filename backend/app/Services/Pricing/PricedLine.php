<?php

namespace App\Services\Pricing;

use App\Services\Builder\ResolvedItem;

final class PricedLine
{
    public function __construct(
        public readonly ResolvedItem $item,
        public readonly int $quantity,
        public readonly ?string $notes = null,
        public readonly ?int $cartItemId = null,
    ) {}

    public function unitPrice(): int { return $this->item->unitPrice(); }
    public function total(): int { return $this->unitPrice() * $this->quantity; }
    public function productId(): int { return $this->item->product->id; }
    public function categoryId(): int { return $this->item->product->category_id; }
}
