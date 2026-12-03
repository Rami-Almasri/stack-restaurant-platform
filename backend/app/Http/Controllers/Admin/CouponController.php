<?php

namespace App\Http\Controllers\Admin;

use App\Enums\CouponType;
use App\Http\Controllers\Controller;
use App\Models\Coupon;
use App\Services\Support\AuditLogger;
use App\Support\Validation\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CouponController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $q = $request->validate(['q' => ['nullable', 'string', 'max:40']])['q'] ?? null;
        $page = Coupon::where('restaurant_id', $this->restaurant()->id)
            ->when($q, fn ($query) => $query->where('code', 'like', '%'.strtoupper($q).'%'))
            ->withSum('redemptions', 'amount')
            ->latest()->paginate(25);

        return $this->ok($page->getCollection()->map(fn ($c) => $this->present($c)), meta: [
            'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request, null);
        $coupon = new Coupon($data);
        $coupon->restaurant_id = $this->restaurant()->id;
        $coupon->code = strtoupper($data['code']);
        $coupon->save();
        $this->audit->log('coupon.created', $coupon, label: $coupon->code);

        return $this->ok($this->present($coupon), 'Coupon created.', 201);
    }

    public function update(Request $request, Coupon $coupon): JsonResponse
    {
        $this->scope($coupon);
        $data = $this->validated($request, $coupon);
        if (isset($data['code'])) {
            $data['code'] = strtoupper($data['code']);
        }
        $coupon->fill($data);
        $changes = AuditLogger::diff($coupon);
        $coupon->save();
        $this->audit->log('coupon.updated', $coupon, $changes, $coupon->code);

        return $this->ok($this->present($coupon));
    }

    public function destroy(Coupon $coupon): JsonResponse
    {
        $this->scope($coupon);
        $coupon->delete();
        $this->audit->log('coupon.deleted', $coupon, label: $coupon->code);

        return $this->ok(null, 'Coupon deleted.');
    }

    private function validated(Request $request, ?Coupon $existing): array
    {
        $req = $existing ? 'sometimes' : 'required';
        $restaurantId = $this->restaurant()->id;

        return $request->validate(array_merge(Rules::translatable('description', false, 200), [
            'code' => [$req, 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/',
                Rule::unique('coupons', 'code')->where('restaurant_id', $restaurantId)->ignore($existing?->id)],
            'type' => [$req, Rule::enum(CouponType::class)],
            'value' => ['sometimes', 'integer', 'min:0', 'max:10000000'],
            'max_discount' => ['nullable', 'integer', 'min:0'],
            'min_order_amount' => ['sometimes', 'integer', 'min:0'],
            'free_ingredient_id' => ['nullable', 'required_if:type,free_ingredient', Rule::exists('ingredients', 'id')->where('restaurant_id', $restaurantId)],
            'buy_quantity' => ['nullable', 'required_if:type,bxgy', 'integer', 'min:1', 'max:20'],
            'get_quantity' => ['nullable', 'required_if:type,bxgy', 'integer', 'min:1', 'max:20'],
            'eligible_product_ids' => ['nullable', 'array'], 'eligible_product_ids.*' => ['integer'],
            'eligible_category_ids' => ['nullable', 'array'], 'eligible_category_ids.*' => ['integer'],
            'first_order_only' => ['sometimes', 'boolean'],
            'usage_limit' => ['nullable', 'integer', 'min:1'],
            'per_customer_limit' => ['nullable', 'integer', 'min:1'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'is_active' => ['sometimes', 'boolean'],
            'is_public' => ['sometimes', 'boolean'],
        ]));
    }

    private function present(Coupon $c): array
    {
        return $c->only(['id', 'code', 'description', 'value', 'max_discount', 'min_order_amount', 'free_ingredient_id', 'buy_quantity',
            'get_quantity', 'eligible_product_ids', 'eligible_category_ids', 'first_order_only', 'usage_limit', 'per_customer_limit',
            'used_count', 'is_active', 'is_public']) + [
                'type' => $c->type->value,
                'starts_at' => $c->starts_at?->toIso8601String(),
                'ends_at' => $c->ends_at?->toIso8601String(),
                'total_discount' => (int) ($c->redemptions_sum_amount ?? 0),
                'state' => ! $c->is_active ? 'inactive' : ($c->ends_at?->isPast() ? 'expired' : ($c->starts_at?->isFuture() ? 'scheduled' : 'active')),
            ];
    }

    private function scope(Coupon $c): void
    {
        abort_unless($c->restaurant_id === $this->restaurant()->id, 404);
    }
}
