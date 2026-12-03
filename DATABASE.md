# Database

Migrations live in `backend/database/migrations`. All money columns are unsigned integers in
minor units, tax is in basis points, and translatable text is JSON `{"en": "…", "ar": "…"}`.

```mermaid
erDiagram
  restaurants ||--o{ opening_hours : has
  restaurants ||--o{ special_hours : has
  restaurants ||--o{ delivery_zones : has
  restaurants ||--o{ dining_tables : has
  restaurants ||--o{ categories : has
  restaurants ||--o{ ingredients : has
  restaurants ||--o{ products : has
  restaurants ||--o{ coupons : has
  restaurants ||--o{ orders : receives
  categories ||--o{ products : groups
  products ||--o{ product_option_groups : "builder steps"
  product_option_groups ||--o{ product_options : offers
  ingredients ||--o{ product_options : "used as"
  ingredients }o--o{ allergens : contains
  products ||--o{ product_option_rules : constrains
  products ||--o{ product_presets : "chef builds"
  products ||--o{ combo_slots : "combo of"
  combo_slots ||--o{ combo_slot_products : accepts
  products }o--o{ products : recommends
  users ||--o{ addresses : saves
  users ||--o{ saved_builds : creates
  users }o--o{ products : favorites
  users ||--o{ carts : owns
  carts ||--o{ cart_items : contains
  users ||--o{ orders : places
  orders ||--o{ order_items : contains
  order_items ||--o{ order_item_options : "customisation rows"
  orders ||--o{ order_status_histories : logs
  orders ||--o{ payments : "paid by"
  orders ||--o{ coupon_redemptions : uses
  coupons ||--o{ coupon_redemptions : redeemed
  ingredients ||--o{ inventory_movements : ledger
  orders ||--o{ inventory_movements : consumes
  users ||--o{ reviews : writes
  products ||--o{ reviews : receives
```

## Tables

### Restaurant
| Table | Notes |
|---|---|
| `restaurants` | name, slug, translatable tagline/description, `currency` (ISO), `timezone`, contact, lat/lng, `tax_rate_bps`, `tax_inclusive`, `tax_on_delivery`, order-type toggles, min order, prep/delivery minutes, scheduling, `accepting_orders`, `branding` JSON |
| `opening_hours` | one row per weekday (`0`=Sunday); `closes_at < opens_at` means past midnight. Unique `(restaurant_id, day_of_week)` |
| `special_hours` | holidays and special days; unique `(restaurant_id, date)` |
| `delivery_zones` | fee, min order, free-over threshold, `max_distance_km` ring, extra minutes |
| `dining_tables` | table number, unique `qr_token` |

### Catalog / composition engine
| Table | Notes |
|---|---|
| `categories` | translatable, unique `(restaurant_id, slug)`, soft deletes |
| `allergens` | dictionary (`code` unique) |
| `ingredients` | price, calories + macros, `visual` JSON, `animation` JSON, dietary JSON, `is_available`, `track_stock`, `stock_quantity` (portions, **not mass-assignable**), `low_stock_threshold`; unique `(restaurant_id, slug)`; soft deletes |
| `allergen_ingredient` | pivot |
| `products` | `type` (item/combo), `builder_template`, `base_price`, `compare_at_price`, `base_calories`, flags, dietary, publication window (`published_at`/`unpublished_at`), daily window (`available_from/until`, `available_days`), rating aggregates (from verified reviews only), `config_version`, SEO JSON; soft deletes |
| `product_option_groups` | step, selection, min/max, `free_selections`, sort |
| `product_options` | product-specific option over an ingredient (or plain choice): price/calorie overrides, default qty, min/max qty, removable, reorderable, `layer_order`, `portions_per_unit`, `visual_override` |
| `product_option_rules` | `excludes` / `requires` between two options (cascade with options) |
| `product_presets` | chef's builds (configuration JSON) |
| `product_recommendations` | cross-sell pivot with sort |
| `combo_slots`, `combo_slot_products` | combo composition with per-choice `extra_price` |

### Customers
| Table | Notes |
|---|---|
| `users` | `role` (customer/admin/manager/kitchen/driver, **not mass-assignable**), locale, notification preferences, marketing opt-in, soft deletes |
| `addresses` | label, recipient, phone, line1/building/floor/apartment/city, notes, delivery instructions, lat/lng, default flag |
| `saved_builds` | favourites (`is_favorite`) and share links (unique `share_token`, guests allowed) |
| `favorites` | user ↔ product |
| `carts` | unique UUID `token`, optional user, coupon code, `converted_at` (powers abandonment analytics) |
| `cart_items` | product, quantity, normalised configuration, notes, `saved_for_later` |

### Orders (historical records)
| Table | Notes |
|---|---|
| `orders` | human `number` (unique per restaurant), unique `tracking_token`, `idempotency_key` (unique per restaurant), status/type/priority, payment method/status, customer contact snapshot, `delivery_address` JSON snapshot, zone/table/driver/coupon references (**nullOnDelete**), all totals, `pricing_breakdown` JSON, customer `notes`, staff-only `internal_notes`, scheduling and per-status timestamps |
| `order_items` | product reference (nullOnDelete) + **snapshot**: name, slug, config version, base/options/unit price, quantity, line total, calories, `configuration` and `snapshot` JSON |
| `order_item_options` | one row per selected or removed option: name, step, qty, default qty, unit/total price, `change` (added/removed/extra/reduced/default/chosen). Indexed `(ingredient_id, change)` for analytics |
| `order_status_histories` | every transition with actor and note |
| `payments` | provider, provider reference (unique per provider), amount, status, checkout URL |
| `payment_webhook_events` | unique `(provider, event_id)`, which makes webhooks idempotent |
| `coupons` | type (percent in bps / fixed / free_delivery / free_ingredient / bxgy), limits, eligibility JSON, schedule, `is_public`, `used_count`; soft deletes |
| `coupon_redemptions` | per order; unique `(coupon_id, order_id)` |
| `reviews` | unique `(user_id, product_id)`, tied to a delivered order |
| `inventory_movements` | append-only stock ledger with reason (`order`, `cancellation`, `restock`, `adjustment`, `waste`) and `balance_after` |

### Platform
| Table | Notes |
|---|---|
| `analytics_events` | first-party events (consent-gated), indexed `(name, created_at)` and `(product_id, name)` |
| `audit_logs` | who/what/when with `changes` `{field: [old, new]}` |
| `contact_messages` | support inbox |
| `data_requests` | GDPR export/delete requests |
| `notifications` | Laravel database notifications (customer + staff) |
| `personal_access_tokens`, `jobs`, `cache`, `sessions` | framework |

## Integrity rules

- **Foreign keys everywhere.** Catalog → restaurant cascades. Orders use `restrictOnDelete` for
  the restaurant and `nullOnDelete` for products, coupons, zones, tables and drivers, so history
  survives catalog changes.
- **Soft deletes** on products, categories, ingredients, coupons and users. Deleted ingredients
  read as unavailable in the builder; old orders still render from their snapshots.
- **Order creation is one transaction.** The restaurant row (numbering), coupon row (usage) and
  ingredient rows (stock, locked in id order to avoid deadlocks) are locked with
  `SELECT … FOR UPDATE`.
- **Stock never goes negative**; every change is a ledger row, and cancelling or rejecting an
  order releases exactly what it consumed.
