# Testing

## Running

```bash
# Backend — PHPUnit on in-memory SQLite (no MySQL needed)
cd backend
php artisan test
php artisan test --filter=OrderPlacementTest

# Frontend — Vitest + Testing Library (jsdom)
cd frontend
npm test              # run once
npm run test:watch    # watch mode
npm run typecheck     # strict TypeScript across the app
npm run build         # type-check + production bundle
```

## The shared pricing fixture

`shared/fixtures/pricing-cases.json` describes one product (bun, protein, cheese, toppings,
sauces with a free extra, extras, plus an *excludes* and a *requires* rule) and a list of cases
with the expected validity, unit price, calories or issue code.

- `backend/tests/Feature/SharedPricingFixtureTest.php` builds the product in the database and
  runs every case through `ConfigurationResolver`.
- `frontend/src/builder/engine.test.ts` builds the same product as an engine payload and runs
  every case through `resolve()`.

If either engine changes behaviour, one suite fails. Add a case to the JSON and both engines are
tested against it.

## Coverage map

| Area | Tests |
|---|---|
| Base price, extra ingredients, multiple quantities, removing defaults (no refund), free extra selections, max quantity, exclusions, dependencies, required groups, non-removable layers | `SharedPricingFixtureTest` (backend) · `engine.test.ts` (frontend) |
| Layer ordering, reordering, fixed layers, newly added layers, quantity in layers, unavailable / out-of-stock ingredients, snapshot contents, builder endpoint | `BuilderEngineTest` · `engine.test.ts` |
| **Spec §109**: burger $8 + cheese ×2 $2 + bacon $2 + delivery $3 − coupon $2 = **$13** | `OrderPlacementTest::test_spec_pricing_example_totals_exactly_13_dollars` |
| **Spec §110**: `price=0` / `total=1` from the client are ignored (order and cart) | `test_client_supplied_prices_are_ignored`, `test_cart_item_price_fields_are_ignored` |
| Tax exclusive / inclusive, delivery fee, free-delivery coupon | `OrderPlacementTest`, `Unit/OrderTotalsTest` |
| Double submit → one order; missing idempotency key | `test_double_submit_creates_a_single_order`, `test_idempotency_key_is_required` |
| Inventory reduction, overselling prevented, stock sold out between cart and checkout | `test_inventory_is_reduced_and_overselling_is_prevented`, `test_stock_that_sells_out_between_cart_and_checkout_blocks_the_order` |
| Cancellation returns stock and coupon usage | `test_cancelling_returns_stock_and_coupon_usage` |
| Historical orders unaffected by later price/name changes | `test_order_snapshot_survives_later_price_changes` |
| Expired coupon, minimum order, usage limit, percent max discount, first-order only | `OrderPlacementTest` |
| Closed restaurant, re-order with unavailable ingredient | `OrderPlacementTest` |
| Guests / customers blocked from admin; kitchen can toggle availability but not prices; driver restrictions; manager price change audited; only admin manages staff; role not mass-assignable; customers can't read other customers' orders; kitchen state machine and invalid transitions; cash settled on completion | `AuthorizationTest` |
| Online order unpaid until a **verified** webhook; invalid signature rejected; duplicate webhook processed once; kitchen can't confirm unpaid online orders | `PaymentWebhookTest` |
| Only verified buyers review, once; comment sanitised; rating aggregate | `ReviewTest` |
| Sitemap, robots, server-injected meta + JSON-LD (no invented ratings), SEO API, OG image | `SeoTest` |
| Option card (price/kcal impact, allergens, disabled when unavailable, quantity stepper), quantity limits, accessible food visual description | `frontend/src/test/components.test.tsx` |

## Manual QA checklist

- **Mobile builder** (iPhone SE width and a mid-range Android): visual stays visible, steps
  scroll, sticky price bar doesn't cover controls, drag-rotate doesn't block page scroll
  (`touch-pan-y`).
- **Keyboard**: tab through options (radio/checkbox semantics), steppers, the layers drawer
  (↑/↓ buttons), dialogs (focus trap, Esc), and the visual (←/→ rotate, ↑/↓ tilt when focused).
- **Reduced motion** (OS setting): layers fade instead of dropping; no auto-rotation.
- **Screen reader**: the visual announces its layers ("Bun, Cheddar ×2…"); price changes are
  announced politely; rule messages use `role="alert"`.
- **Arabic**: switch language; layout mirrors (logical properties), drawers slide from the start
  edge, slide animations flip direction, numbers and prices are localised, and legal pages are
  translated.
- **Realtime**: stop Reverb; tracking and kitchen switch to polling and keep updating.
- **Kitchen**: two browsers; place an order and confirm the chime and the live card; move it
  through the columns and watch the customer's timeline.
