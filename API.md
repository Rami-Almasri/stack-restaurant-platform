# API reference — `/api/v1`

## Conventions

**Headers**

| Header | Use |
|---|---|
| `Accept: application/json` | always |
| `Accept-Language: en \| ar` | localised names and messages (also `?lang=`) |
| `Authorization: Bearer {token}` | signed-in customer or staff (Sanctum) |
| `X-Cart-Token: {uuid}` | guest cart (returned as `data.token` by cart endpoints) |
| `Idempotency-Key: {8–80 chars}` | **required** on `POST /orders` (one per checkout attempt) |

**Envelope**

```json
{ "success": true, "data": {}, "message": "optional", "meta": { "current_page": 1, "last_page": 3, "per_page": 20, "total": 57 } }
```

**Errors**

```json
{ "success": false, "message": "Avocado is no longer available. Please choose another option.",
  "code": "invalid_configuration",
  "errors": { "configuration": ["…"] },
  "issues": [ { "code": "ingredient_unavailable", "message": "…", "option_id": 52 } ] }
```

| Status | Typical `code` |
|---|---|
| 400 | `http_400` (e.g. missing idempotency key, bad webhook signature) |
| 401 | `unauthenticated` |
| 403 | `forbidden` |
| 404 | `not_found` |
| 409 | `restaurant_closed`, `not_accepting`, `invalid_transition`, `payment_pending`, `out_of_stock`, `idempotency_conflict` |
| 422 | validation (`errors`), `invalid_configuration` (`issues`), `coupon_*`, `min_order`, `zone_required`, `out_of_zone`, `schedule_invalid`… |
| 429 | `too_many_requests` |
| 500 | `server_error` (no internals outside debug mode) |

Money is always an **integer in minor units** (cents). Timestamps are ISO-8601.

**Rate limits** (per user, or per IP for guests): API 180/min · login and register 5/min per
email+IP and 10/min per IP · password reset 3/min · coupons 10/min · orders 6/min ·
analytics 60/min · public writes (share links, contact) 10/min.

---

## Storefront (public)

| Method | Path | Description |
|---|---|---|
| GET | `/restaurant` | Branding, hours (incl. next 7 days), open now, order types, zones, payment methods, tax, realtime config |
| GET | `/categories` | Active categories with product counts |
| GET | `/products` | Menu cards. Filters: `q`, `category`, `dietary[]` (vegetarian, vegan, halal, spicy, gluten_free, low_calorie, high_protein), `exclude_allergens[]`, `max_price`, `max_calories`, `flags[]` (popular, new, featured, customizable), `sort` (price_asc, price_desc, calories, popular) |
| GET | `/products/{slug}` | Detail: description, default ingredients, nutrition, allergens, layers, SEO, recommendations |
| GET | `/products/{slug}/builder` | Full builder payload (groups, options with visuals/animations/availability, rules, presets, combo slots, default configuration) |
| GET | `/products/{slug}/reviews` | Published, verified reviews (paginated) |
| GET | `/search?q=` | Products, categories, ingredients (typo-tolerant) |
| GET | `/allergens` | Allergen dictionary |
| GET | `/offers` | Public, currently valid promotions |
| GET | `/tables/{token}` | Resolve a dine-in QR code |
| POST | `/builder/price` | Authoritative price/validation for `{product_id, quantity?, configuration}` |
| POST | `/builds` | Create a share link for `{product_id, configuration, name?}` |
| GET | `/builds/{token}` | Shared creation |
| GET | `/seo?path=` | SEO metadata for a storefront path |
| GET | `/content/faq` | FAQ entries (localised) |
| POST | `/contact` | Support message `{topic, name, email, order_number?, message}` |
| POST | `/analytics/events` | `{session_id, events:[{name, product_id?, properties?}]}`. Only allow-listed names; send only after consent |

## Cart

All cart responses return the full cart re-priced by the server:
`{ token, items[], saved_for_later[], item_count, coupon_code, quote, has_issues }`.
Each line carries `unit_price`, `line_total`, `changes[]`, `layers[]`, `nutrition`, `allergens`
and `issues[]`.

| Method | Path | Body |
|---|---|---|
| GET | `/cart` | query: `type`, `zone_id`, `latitude`, `longitude`, `phone` (for the quote) |
| POST | `/cart/items` | `{product_id, quantity, configuration?, notes?}` (prices are never accepted) |
| PATCH | `/cart/items/{id}` | `{quantity?, configuration?, notes?, saved_for_later?}` |
| DELETE | `/cart/items/{id}` | |
| POST | `/cart/items/{id}/duplicate` | |
| POST | `/cart/coupon` (alias `/coupons/validate`) | `{code}`. Validated immediately with the exact reason on failure |
| DELETE | `/cart/coupon` | |
| POST | `/cart/quote` | same context as GET |

Example: add a Classic Chicken with double cheddar, no tomato, plus bacon:

```http
POST /api/v1/cart/items
X-Cart-Token: 0b5f…
Content-Type: application/json

{ "product_id": 1, "quantity": 1,
  "configuration": { "options": [ {"id":1,"qty":1}, {"id":4,"qty":1}, {"id":7,"qty":2},
                                  {"id":17,"qty":1}, {"id":18,"qty":1}, {"id":24,"qty":1} ] } }
```

## Orders

| Method | Path | Description |
|---|---|---|
| POST | `/orders` | Place an order from the cart (requires `Idempotency-Key`) |
| GET | `/orders/track/{tracking_token}` | Public tracking / receipt (no auth) |
| POST | `/orders/track/{tracking_token}/pay` | Resume online payment → `{checkout_url}` |

`POST /orders` body:

```json
{ "type": "delivery", "payment_method": "cash",
  "customer_name": "Rami Saleh", "customer_phone": "+971501112233", "customer_email": "rami@example.com",
  "address_id": 3,
  "address": { "recipient_name": "…", "phone": "…", "line1": "…", "building": "…", "floor": "…", "apartment": "…",
               "city": "…", "delivery_instructions": "…", "latitude": 25.23, "longitude": 55.27 },
  "delivery_zone_id": 1, "table_token": "table-12-…", "scheduled_for": "2026-12-04T19:30:00+04:00",
  "coupon_code": "WELCOME10", "notes": "Extra napkins please" }
```

Use either `address_id` (signed in) or `address`. If the address has coordinates the zone is
picked automatically; otherwise send `delivery_zone_id`.

Responses: `201` with the order (`number`, `tracking_token`, `status`, totals, `items[]` built from
snapshots, `timeline[]`, `estimated_ready_at`, `estimated_delivery_at`, `checkout_url` for online
payments). A retry with the same key returns `200` and the **same** order. Any `price`, `total` or
`discount` fields in the body are ignored.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{name, email, phone?, password, password_confirmation, locale?, marketing_opt_in?}` → `{token, user}` |
| POST | `/auth/login` | `{email, password, device?}` → `{token, user}` |
| POST | `/auth/logout` | revokes current token |
| GET / PATCH | `/auth/me` | profile, locale, notification preferences, marketing opt-in |
| PUT | `/auth/password` | `{current_password, password, password_confirmation}` (revokes other tokens) |
| POST | `/auth/forgot-password` | always the same response (no account enumeration) |
| POST | `/auth/reset-password` | `{token, email, password, password_confirmation}` |
| POST | `/auth/email/verification-notification` | |
| GET | `/auth/email/verify/{id}/{hash}` | signed link → redirects to the storefront |

`user` includes `role`, `is_staff` and `permissions[]` (for UI only; every check happens server-side).

## Customer account (`auth:sanctum`, prefix `/me`)

`GET orders` · `GET orders/{id}` · `POST orders/{id}/cancel` (pending only) ·
`POST orders/{id}/reorder` → `{cart_token, added, problems[]}` ·
`GET|POST addresses` · `PATCH|DELETE addresses/{id}` ·
`GET favorites` · `POST favorites/{product}` (toggle) ·
`GET|POST builds` · `PATCH|DELETE builds/{id}` ·
`GET notifications` · `POST notifications/read` ·
`POST reviews/{product}` `{rating 1–5, comment?}` (only after a delivered order containing it; once per product) ·
`POST privacy/export` (emails a signed download link) ·
`DELETE privacy/account` `{password}` (anonymises orders, deletes personal data).

## Staff

| Method | Path | Permission |
|---|---|---|
| GET | `/kitchen/orders` | `kitchen.view` (active plus completed in the last 3 h) |
| PATCH | `/kitchen/orders/{id}/status` | `orders.update_status` `{status, note?}` |
| GET | `/driver/orders` | `delivery.view` (own assignments only) |
| PATCH | `/driver/orders/{id}/status` | assigned driver: `out_for_delivery` or `delivered` |

## Admin (`auth:sanctum` + staff, prefix `/admin`)

| Area | Endpoints | Permission |
|---|---|---|
| Dashboard | `GET dashboard?from&to`, `GET reports/sales?period=day\|week\|month`, `GET reports/also-ordered/{product}` | `dashboard.view` |
| Exports | `GET reports/export/{orders\|products\|ingredients\|coupons}?from&to` (CSV) | `reports.export` |
| Orders | `GET orders` (q, status, type, payment_status, from, to, per_page), `GET orders/{id}`, `GET orders/{id}/receipt`, `GET drivers` | `orders.view` |
| | `PATCH orders/{id}` (priority, internal_notes, driver_id) | `orders.manage` |
| | `PATCH orders/{id}/status` | `orders.update_status` (refund needs `orders.manage`) |
| Catalog | `GET categories`, `GET products`, `GET products/{id}` (incl. builder definition + preview) | `catalog.view` |
| | `POST/PATCH/DELETE categories`, `POST categories/reorder`, `POST/PATCH/DELETE products`, `POST products/bulk`, `PUT products/{id}/builder`, `POST ingredients`, `DELETE ingredients/{id}`, `POST uploads` | `catalog.manage` (+ `pricing.manage` for price fields and builder sync) |
| Inventory | `GET ingredients`, `GET ingredients/{id}/movements` | `inventory.view` |
| | `PATCH ingredients/{id}` (availability only with `inventory.manage`; other fields need `catalog.manage`), `POST ingredients/{id}/stock` `{mode: add\|remove\|set, quantity, reason, note}` | `inventory.manage` |
| Coupons | `GET/POST coupons`, `PATCH/DELETE coupons/{id}` | `coupons.manage` |
| People | `GET customers`, `GET messages`, `POST messages/{id}/resolve` | `customers.view` |
| | `GET/POST staff`, `PATCH/DELETE staff/{id}` | `staff.manage` |
| | `GET audit` | `audit.view` |
| Settings | `GET/PATCH settings`, `PUT settings/hours`, `PUT settings/zones`, `POST settings/tables`, `PATCH/DELETE settings/tables/{id}` | `settings.manage` |
| Notifications | `GET notifications`, `POST notifications/read` | staff |

`PUT products/{id}/builder` replaces the full builder definition in one transaction:

```json
{ "is_customizable": true,
  "groups": [ { "id": 3, "name": {"en":"Cheese","ar":"الجبن"}, "step": "cheese", "selection": "multiple",
                "min_select": 0, "max_select": 2, "free_selections": 0,
                "options": [ { "id": 7, "key": "7", "ingredient_id": 10, "price": null, "is_default": true,
                               "default_quantity": 1, "max_quantity": 3, "is_removable": true,
                               "is_reorderable": true, "layer_order": 30, "is_active": true },
                             { "key": "new-1", "ingredient_id": 12, "price": 125, "max_quantity": 2, "layer_order": 32 } ] } ],
  "rules":   [ { "type": "excludes", "option_key": "new-1", "target_key": "7", "message": {"en": "…"} } ],
  "presets": [ { "name": {"en":"Chef's Double"}, "options": [ {"key":"7","qty":2} ], "layers": [] } ] }
```

New options use temporary `key`s, which rules and presets can reference in the same request.
Presets are validated and the whole save rolls back if one is invalid. `config_version` increments.

## Webhooks & web routes

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/webhooks/payments/stripe` | Stripe events (signature-verified, de-duplicated) |
| POST | `/api/broadcasting/auth` | Private channel auth (Bearer token) |
| GET | `/sitemap.xml`, `/robots.txt` | dynamic |
| GET | `/og-default.png`, `/og/builds/{token}.png` | generated social previews |
| GET | `/privacy/exports/{id}` | signed, expiring data-export download |
| GET | `/{any}` | SPA with server-injected SEO tags |

**Broadcast events**: `order.placed` on `private-kitchen.{restaurantId}`, `order.status` on
`private-kitchen.{restaurantId}`, `order.{trackingToken}` and `private-driver.{driverId}`.
