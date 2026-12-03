# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    SPA[React SPA<br/>storefront · builder · kitchen · admin]
    ENG[Client engine<br/>src/builder/engine.ts]
  end
  subgraph Laravel
    API[/REST API /api/v1/]
    SHELL[SEO shell + sitemap + OG images]
    RES[ConfigurationResolver]
    CALC[CheckoutCalculator]
    ORD[OrderService / OrderStatusService]
    INV[InventoryService]
    PAY[PaymentManager]
    EVT[Events → queued listeners]
  end
  DB[(MySQL / MariaDB)]
  Q[(Queue: database / Redis)]
  WS[Reverb websockets]
  STRIPE[Stripe]

  SPA -- JSON + Bearer --> API
  SPA --- ENG
  API --> RES --> DB
  API --> CALC --> RES
  API --> ORD --> CALC
  ORD --> INV --> DB
  ORD --> PAY --> STRIPE
  STRIPE -- signed webhook --> API
  ORD --> EVT --> Q
  Q --> WS --> SPA
  SHELL --> DB
```

The SPA talks to the Laravel API over `/api/v1`. Laravel also serves the built SPA for storefront
URLs, injecting SEO tags server-side so crawlers never need JavaScript.

## Key decisions

| Decision | Why |
|---|---|
| **Money as integer minor units; tax in basis points** | No floating-point drift; identical results in PHP and TS. |
| **Translatable fields as JSON `{en, ar}`** | Two locales today, more later, without join tables. `HasTranslations` resolves by request locale (`Accept-Language`). |
| **One pricing path on the server: `CheckoutCalculator`** | The cart summary, the checkout quote and order placement run the same code, so the number shown before paying is produced by the code that charges. |
| **Client engine mirrors the server engine** | Instant feedback (price, calories, layers, rule messages) without a round trip, but never authoritative. A shared fixture (`shared/fixtures/pricing-cases.json`) keeps the two in lockstep. |
| **Order items are snapshots** | Name, prices, options, layers and visuals are copied onto `order_items.snapshot` and normalised into `order_item_options`. Catalog edits or deletions never change history. |
| **CSS/SVG "turntable" instead of Three.js** | Food is built from procedural SVG slices whose surface details are placed by polar angle; rotating spins the details. It reads as 3D, costs a few hundred SVG nodes, needs no textures or WebGL, and stays smooth on mid-range phones. Three.js would add ~600 KB and GPU load for little gain here. |
| **Version-stamped catalog cache** | Public menu/builder payloads are cached under `catalog:v{N}:{locale}:…`. Any admin change or stock movement calls `CatalogCache::bump()`. Works on every cache store (no tags needed) and invalidation is O(1). |
| **Sanctum bearer tokens** | The SPA may run on another origin (Vite dev, CDN); tokens avoid cookie/CSRF coupling. Token abilities distinguish customer vs staff. |
| **Permission gates from one map** | `config/permissions.php` maps roles to permissions; `AppServiceProvider` registers a Gate per permission. Routes use `can:` middleware and controllers add finer checks (e.g. kitchen may toggle availability but not change prices). The frontend only hides UI. |
| **Events dispatched after commit** | `OrderPlaced`, `OrderStatusChanged`, `PaymentCompleted`… implement `ShouldDispatchAfterCommit`, so listeners never see uncommitted data. Broadcasts and notifications are queued, so order placement never waits on email or websockets. |
| **Restaurant scoping everywhere** | Every catalog/order row has `restaurant_id`; `RestaurantContext` resolves the current restaurant. Multi-branch support means changing that one resolver, not the schema. |
| **Provider-agnostic integrations** | Payments behind `PaymentGateway`; maps via plain lat/lng distance rings; analytics behind provider objects; WhatsApp as an optional notification channel that turns itself on only when configured. |

## Backend layers

```
Http/Controllers  thin: validate (Form Requests / validate()), authorise, call a service, return a Resource
Http/Resources    the only shape that leaves the API (public, kitchen and admin variants)
Services/*        business logic (Builder, Ordering, Pricing, Payments, Restaurant, Seo, Support)
Models            relationships, casts, small domain helpers; orders are not mass-assignable
Enums             OrderStatus (state machine), Role, CouponType, BuilderTemplate…
Events/Listeners  side effects (notifications, broadcasts, low-stock alerts)
Jobs              GDPR data export / deletion
```

Repositories were deliberately not added: Eloquent plus focused services keeps the code smaller
without hiding queries.

## Request lifecycle: placing an order

```mermaid
sequenceDiagram
  participant C as Customer (SPA)
  participant A as OrderController
  participant S as OrderService
  participant K as CheckoutCalculator
  participant I as InventoryService
  participant DB as Database
  participant Q as Queue

  C->>A: POST /orders (Idempotency-Key, X-Cart-Token)
  A->>S: findByIdempotencyKey → existing? return it
  A->>S: place(cart, payload)
  S->>S: orderable? (accepting, type enabled, open or valid schedule, table, address)
  S->>K: calculate(items, context, strict)
  K-->>S: lines + coupon + delivery + totals
  S->>DB: BEGIN
  S->>DB: lock restaurant row → next order number
  S->>DB: lock coupon row → re-check usage limit
  S->>DB: insert order, items (snapshots), item options, coupon redemption
  S->>I: consume(portions) → SELECT … FOR UPDATE ingredients, decrement, ledger
  S->>DB: status history, payment record, clear cart
  S->>DB: COMMIT
  S-->>Q: OrderPlaced (after commit) → kitchen broadcast, notifications
  A->>A: gateway.startCheckout() (Stripe only, after commit)
  A-->>C: 201 order (+ checkout_url)
```

Failure anywhere inside the transaction rolls everything back (stock, coupon, order). A unique
index on `(restaurant_id, idempotency_key)` turns a concurrent double-submit into a single order.

## Order lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> confirmed: kitchen accepts (online orders must be paid)
  pending --> rejected
  pending --> cancelled: customer or staff
  confirmed --> preparing
  confirmed --> cancelled
  preparing --> ready
  preparing --> cancelled
  ready --> out_for_delivery: delivery only
  ready --> delivered: pickup / dine-in
  ready --> cancelled
  out_for_delivery --> delivered
  delivered --> refunded
  cancelled --> refunded
  rejected --> refunded
```

`OrderStatusService` is the only code that changes status. It enforces the transitions and who
may perform them:
- Customers can cancel only while an order is pending.
- Drivers can update only orders assigned to them.
- Refunds need `orders.manage`.

It also applies the side effects. Cancelling or rejecting releases stock and coupon usage, a cash
order is settled on delivery, and every change is written to `order_status_histories`.

## Payment lifecycle

```mermaid
sequenceDiagram
  participant C as Customer
  participant L as Laravel
  participant S as Stripe
  C->>L: place order (payment_method=stripe)
  L->>L: order pending + payment pending
  L->>S: create Checkout Session (server total, Idempotency-Key)
  L-->>C: checkout_url
  C->>S: pays
  S-->>C: redirect to /orders/{token}?paid=1 (informational only)
  S->>L: webhook checkout.session.completed (signed)
  L->>L: verify HMAC + timestamp, de-dupe by event id
  L->>L: lock payment row; if not paid → mark paid, order.payment_status = paid
  L-->>C: live update via Reverb
```

The success redirect never changes state; only verified webhooks do. Kitchen staff can't confirm
an online order until it's paid. Cash orders are settled when they are marked delivered.

## Authentication & authorisation

- `POST /auth/login` returns a Sanctum token (30-day expiry). Logout revokes it, and changing the
  password revokes every other token.
- Roles: `customer`, `admin`, `manager`, `kitchen`, `driver`. `role` is not mass-assignable;
  registration always creates customers.
- Order access goes through `OrderPolicy`: the owner, staff with `orders.view`, or the assigned driver.
- Broadcast channels: `private-kitchen.{restaurantId}` (kitchen/orders permission),
  `private-driver.{id}` (that driver) and public `order.{trackingToken}`. The token is an
  unguessable UUID and the payload contains no personal data.
- Rate limits: login, password reset, coupons, orders, analytics and public writes each have a
  named limiter.

## Caching, performance and N+1 safety

- `ProductLoader::BUILDER_RELATIONS` eager-loads everything the resolver needs in a fixed number
  of queries.
- `Model::preventLazyLoading()` is on outside production and logs any lazy load, so N+1s show up
  during development.
- Menu, builder payloads, categories, allergens and the sitemap are cached per catalog version.
  `restaurant` stays uncached because "open now" must be live.
- Analytics aggregate in SQL (`joinSub` on valid order ids) instead of loading orders into PHP.
- Indexes cover hot paths: orders by `(restaurant, status, placed_at)`, `(user, placed_at)`,
  `(driver, status)`; analytics by `(name, created_at)`; options by `(ingredient, change)`.
- Frontend: route-level code splitting (admin and kitchen never load on the storefront), the
  realtime client loads lazily, there are no web fonts, transform/opacity animations only, and
  reduced motion plus low-core devices get light animations.

## Observability

- A `Server-Timing` header on every API response.
- Structured `http.slow_request` warnings above 800 ms.
- `eloquent.lazy_load` warnings in development.
- Payment and WhatsApp failures are logged without secrets or card data.
- The React `ErrorBoundary` calls `window.__reportError` if an error reporter such as Sentry is
  installed. Sentry stays optional (`SENTRY_LARAVEL_DSN`).

## Extensibility notes

- **More branches:** add a branch picker that sets `RestaurantContext`, optionally move per-branch
  availability into a pivot table. Every query is already scoped.
- **New payment provider:** implement `PaymentGateway` and register it in `config/payments.php`.
- **New builder template (pizza, salad…):** add an enum case with a layout, plus a renderer in
  `FoodStack` if the layout is new (`radial` and `bowl` already exist). See BUILDER.md.
- **Loyalty, referrals, gift cards:** `coupons`, `coupon_redemptions` and the order totals
  pipeline are the integration points. A points ledger table mirrors the inventory ledger pattern.
