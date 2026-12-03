<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderItem;
use App\Services\Support\AnalyticsService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DashboardController extends Controller
{
    public function __construct(private readonly AnalyticsService $analytics) {}

    public function index(Request $request): JsonResponse
    {
        [$from, $to] = $this->range($request);

        return $this->ok($this->analytics->dashboard($this->restaurant(), $from, $to));
    }

    public function sales(Request $request): JsonResponse
    {
        [$from, $to] = $this->range($request);
        $period = $request->validate(['period' => ['nullable', 'in:day,week,month']])['period'] ?? 'day';

        return $this->ok($this->analytics->salesSeries($this->restaurant(), $from, $to, $period));
    }

    public function alsoOrdered(int $product): JsonResponse
    {
        return $this->ok($this->analytics->alsoOrdered($this->restaurant(), $product));
    }

    /** CSV exports: orders | products | ingredients | coupons. Streams rows; never loads all into memory. */
    public function export(Request $request, string $report): StreamedResponse
    {
        abort_unless(in_array($report, ['orders', 'products', 'ingredients', 'coupons'], true), 404);
        [$from, $to] = $this->range($request);
        $r = $this->restaurant();
        $filename = "stack-$report-{$from->format('Ymd')}-{$to->format('Ymd')}.csv";

        return response()->streamDownload(function () use ($report, $from, $to, $r) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM for Excel (Arabic names)
            $money = fn (int $v) => number_format($v / 100, 2, '.', '');
            $orders = Order::where('restaurant_id', $r->id)->whereBetween('placed_at', [$from, $to]);

            switch ($report) {
                case 'orders':
                    fputcsv($out, ['number', 'placed_at', 'status', 'type', 'payment_method', 'payment_status', 'subtotal', 'discount', 'delivery_fee', 'tax', 'total', 'coupon']);
                    $orders->orderBy('id')->chunk(500, function ($chunk) use ($out, $money, $r) {
                        foreach ($chunk as $o) {
                            fputcsv($out, [$o->number, $o->placed_at->setTimezone($r->timezone)->format('Y-m-d H:i'), $o->status->value, $o->type->value,
                                $o->payment_method, $o->payment_status->value, $money($o->subtotal), $money($o->discount_total),
                                $money($o->delivery_fee), $money($o->tax_total), $money($o->total), $o->coupon_code]);
                        }
                    });
                    break;
                case 'products':
                    fputcsv($out, ['product', 'units', 'revenue', 'customized_units']);
                    foreach ($this->analytics->topProducts($r, $from, $to, 1000) as $row) {
                        fputcsv($out, [$row['product_name'], $row['units'], $money((int) $row['revenue']), $row['customized_units']]);
                    }
                    break;
                case 'ingredients':
                    fputcsv($out, ['ingredient', 'change', 'times', 'revenue']);
                    \App\Models\OrderItemOption::query()
                        ->join('order_items', 'order_items.id', '=', 'order_item_options.order_item_id')
                        ->whereIn('order_items.order_id', $orders->clone()->whereNotIn('status', ['cancelled', 'rejected', 'refunded'])->select('id'))
                        ->selectRaw('order_item_options.name, order_item_options.change, SUM(order_items.quantity) times, SUM(order_item_options.total_price * order_items.quantity) revenue')
                        ->groupBy('order_item_options.name', 'order_item_options.change')->orderBy('order_item_options.name')
                        ->each(fn ($row) => fputcsv($out, [$row->name, $row->change, $row->times, $money((int) $row->revenue)]));
                    break;
                case 'coupons':
                    fputcsv($out, ['coupon', 'orders', 'discount_given']);
                    $orders->clone()->whereNotNull('coupon_code')->selectRaw('coupon_code, COUNT(*) c, SUM(discount_total) d')->groupBy('coupon_code')
                        ->each(fn ($row) => fputcsv($out, [$row->coupon_code, $row->c, $money((int) $row->d)]));
                    break;
            }
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    private function range(Request $request): array
    {
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);
        $tz = $this->restaurant()->timezone;
        $to = isset($data['to']) ? CarbonImmutable::parse($data['to'], $tz)->endOfDay() : CarbonImmutable::now($tz)->endOfDay();
        $from = isset($data['from']) ? CarbonImmutable::parse($data['from'], $tz)->startOfDay() : $to->subDays(29)->startOfDay();

        return [$from->utc(), $to->utc()];
    }
}
