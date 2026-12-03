<?php

namespace App\Services\Support;

use App\Enums\OrderStatus;
use App\Models\AnalyticsEvent;
use App\Models\Cart;
use App\Models\Ingredient;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderItemOption;
use App\Models\Payment;
use App\Models\Restaurant;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Dashboard + report queries. All aggregation happens in SQL (no loading orders into PHP);
 * revenue counts only orders that weren't cancelled/rejected/refunded.
 */
class AnalyticsService
{
    private const VOID = ['cancelled', 'rejected', 'refunded'];

    public function dashboard(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $orders = $this->orders($r, $from, $to);
        $valid = (clone $orders)->whereNotIn('status', self::VOID);
        $count = (clone $orders)->count();
        $validCount = (clone $valid)->count();
        $revenue = (int) (clone $valid)->sum('total');
        $cancelled = (clone $orders)->whereIn('status', ['cancelled', 'rejected'])->count();

        return [
            'range' => ['from' => $from->toIso8601String(), 'to' => $to->toIso8601String()],
            'kpis' => [
                'revenue' => $revenue,
                'orders' => $count,
                'average_order_value' => $validCount ? intdiv($revenue, $validCount) : 0,
                'cancellation_rate' => $count ? round($cancelled / $count * 100, 1) : 0,
                'new_customers' => User::where('role', 'customer')->whereBetween('created_at', [$from, $to])->count(),
                'avg_prep_minutes' => $this->avgPrepMinutes($r, $from, $to),
                'customization_revenue' => (int) OrderItemOption::query()
                    ->join('order_items', 'order_items.id', '=', 'order_item_options.order_item_id')
                    ->joinSub($valid->clone()->select('id'), 'vo', 'vo.id', '=', 'order_items.order_id')
                    ->sum(DB::raw('order_item_options.total_price * order_items.quantity')),
            ],
            'funnel' => $this->funnel($from, $to),
            'cart_abandonment' => $this->cartAbandonment($r, $from, $to),
            'sales_by_day' => $this->salesSeries($r, $from, $to),
            'by_type' => (clone $valid)->selectRaw('type, COUNT(*) orders, SUM(total) revenue')->groupBy('type')->get(),
            'top_products' => $this->topProducts($r, $from, $to),
            'ingredients' => $this->ingredientInsights($r, $from, $to),
            'popular_builds' => $this->popularBuilds($r, $from, $to),
            'alerts' => $this->alerts($r),
        ];
    }

    public function salesSeries(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to, string $period = 'day'): array
    {
        $rows = $this->orders($r, $from, $to)->whereNotIn('status', self::VOID)
            ->get(['placed_at', 'total'])
            ->groupBy(fn ($o) => match ($period) {
                'week' => $o->placed_at->setTimezone($r->timezone)->startOfWeek()->format('Y-m-d'),
                'month' => $o->placed_at->setTimezone($r->timezone)->format('Y-m'),
                default => $o->placed_at->setTimezone($r->timezone)->format('Y-m-d'),
            });

        $series = [];
        $cursor = $from->setTimezone($r->timezone);
        $end = $to->setTimezone($r->timezone);
        while ($cursor <= $end) {
            $key = match ($period) { 'week' => $cursor->startOfWeek()->format('Y-m-d'), 'month' => $cursor->format('Y-m'), default => $cursor->format('Y-m-d') };
            $series[$key] ??= ['period' => $key, 'orders' => $rows->get($key)?->count() ?? 0, 'revenue' => (int) ($rows->get($key)?->sum('total') ?? 0)];
            $cursor = match ($period) { 'week' => $cursor->addWeek(), 'month' => $cursor->addMonth(), default => $cursor->addDay() };
        }

        return array_values($series);
    }

    public function topProducts(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to, int $limit = 8): array
    {
        return OrderItem::query()
            ->joinSub($this->validOrderIds($r, $from, $to), 'vo', 'vo.id', '=', 'order_items.order_id')
            ->selectRaw('product_id, product_name, SUM(quantity) units, SUM(line_total) revenue, SUM(CASE WHEN options_price > 0 THEN quantity ELSE 0 END) customized_units')
            ->groupBy('product_id', 'product_name')
            ->orderByDesc('units')->limit($limit)->get()->toArray();
    }

    /** Most added / removed / extra ingredients and the extras that earn the most. */
    public function ingredientInsights(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to, int $limit = 6): array
    {
        $base = fn () => OrderItemOption::query()
            ->join('order_items', 'order_items.id', '=', 'order_item_options.order_item_id')
            ->joinSub($this->validOrderIds($r, $from, $to), 'vo', 'vo.id', '=', 'order_items.order_id');
        $top = fn (array $changes) => $base()->whereIn('change', $changes)
            ->selectRaw('order_item_options.name, SUM(order_items.quantity) times')
            ->groupBy('order_item_options.name')->orderByDesc('times')->limit($limit)->get();

        return [
            'most_added' => $top(['added', 'extra']),
            'most_removed' => $top(['removed']),
            'most_chosen' => $top(['chosen']),
            'most_profitable_extras' => $base()->where('total_price', '>', 0)
                ->selectRaw('order_item_options.name, SUM(order_item_options.total_price * order_items.quantity) revenue')
                ->groupBy('order_item_options.name')->orderByDesc('revenue')->limit($limit)->get(),
            'avg_customizations_per_item' => round((float) $base()->whereIn('change', ['added', 'removed', 'extra', 'reduced'])->count() / max(1, OrderItem::joinSub($this->validOrderIds($r, $from, $to), 'vo', 'vo.id', '=', 'order_items.order_id')->count()), 2),
        ];
    }

    /** Most common exact configurations (normalised JSON) per product. */
    public function popularBuilds(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to, int $limit = 5): array
    {
        return OrderItem::query()
            ->joinSub($this->validOrderIds($r, $from, $to), 'vo', 'vo.id', '=', 'order_items.order_id')
            ->where('options_price', '>', 0)
            ->get(['product_name', 'configuration', 'snapshot', 'quantity'])
            ->groupBy(fn ($i) => $i->product_name.'|'.json_encode($i->configuration['options'] ?? []))
            ->map(fn ($g) => [
                'product' => $g->first()->product_name,
                'times' => (int) $g->sum('quantity'),
                'changes' => collect($g->first()->snapshot['options'] ?? [])->whereIn('change', ['added', 'removed', 'extra'])
                    ->map(fn ($o) => ($o['change'] === 'removed' ? 'No ' : '+ ').$o['name'].($o['quantity'] > 1 ? ' ×'.$o['quantity'] : ''))->values(),
            ])
            ->sortByDesc('times')->take($limit)->values()->all();
    }

    /** "Customers who ordered X also added…" */
    public function alsoOrdered(Restaurant $r, int $productId, int $limit = 5): array
    {
        $orderIds = OrderItem::where('product_id', $productId)->pluck('order_id');

        return OrderItem::whereIn('order_id', $orderIds)->where('product_id', '!=', $productId)
            ->selectRaw('product_id, product_name, COUNT(DISTINCT order_id) orders')
            ->groupBy('product_id', 'product_name')->orderByDesc('orders')->limit($limit)->get()->toArray();
    }

    public function funnel(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $counts = AnalyticsEvent::whereBetween('created_at', [$from, $to])
            ->whereIn('name', ['builder_opened', 'builder_completed', 'add_to_cart', 'checkout_started', 'order_completed'])
            ->selectRaw('name, COUNT(DISTINCT session_id) sessions')->groupBy('name')->pluck('sessions', 'name');
        $steps = ['builder_opened', 'builder_completed', 'add_to_cart', 'checkout_started', 'order_completed'];
        $first = (int) ($counts['builder_opened'] ?? 0);

        return array_map(fn ($s) => ['step' => $s, 'sessions' => (int) ($counts[$s] ?? 0), 'rate' => $first ? round(($counts[$s] ?? 0) / $first * 100, 1) : 0], $steps);
    }

    public function cartAbandonment(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $stale = now()->subMinutes(config('stack.cart_abandonment_minutes'));
        $carts = Cart::where('restaurant_id', $r->id)->whereBetween('created_at', [$from, $to])->whereHas('items');
        $total = (clone $carts)->count() + Cart::where('restaurant_id', $r->id)->whereBetween('created_at', [$from, $to])->whereNotNull('converted_at')->whereDoesntHave('items')->count();
        $abandoned = (clone $carts)->whereNull('converted_at')->where('updated_at', '<', $stale)->count();

        return ['carts' => $total, 'abandoned' => $abandoned, 'rate' => $total ? round($abandoned / $total * 100, 1) : 0];
    }

    public function alerts(Restaurant $r): array
    {
        $longPrepCutoff = now()->subMinutes($r->prep_time_minutes * 2);

        return [
            'low_stock' => Ingredient::where('restaurant_id', $r->id)->where('track_stock', true)
                ->whereColumn('stock_quantity', '<=', 'low_stock_threshold')->orderBy('stock_quantity')
                ->get()->map(fn ($i) => ['id' => $i->id, 'name' => $i->translate('name'), 'stock' => $i->stock_quantity, 'available' => $i->is_available]),
            'pending_orders' => Order::where('restaurant_id', $r->id)->where('status', 'pending')->count(),
            'long_preparation' => Order::where('restaurant_id', $r->id)->where('status', 'preparing')->where('preparing_at', '<', $longPrepCutoff)->count(),
            'failed_payments' => Payment::where('status', 'failed')->where('created_at', '>=', now()->subDay())->count(),
        ];
    }

    private function avgPrepMinutes(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to): ?float
    {
        $rows = $this->orders($r, $from, $to)->whereNotNull('ready_at')->whereNotNull('confirmed_at')->get(['confirmed_at', 'ready_at']);
        if ($rows->isEmpty()) {
            return null;
        }

        return round($rows->avg(fn ($o) => $o->confirmed_at->diffInSeconds($o->ready_at) / 60), 1);
    }

    private function orders(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to): Builder
    {
        return Order::where('restaurant_id', $r->id)->whereBetween('placed_at', [$from, $to]);
    }

    private function validOrderIds(Restaurant $r, CarbonImmutable $from, CarbonImmutable $to): Builder
    {
        return $this->orders($r, $from, $to)->whereNotIn('status', self::VOID)->select('id');
    }
}
