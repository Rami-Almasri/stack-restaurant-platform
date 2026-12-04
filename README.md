# STACK. — Build it your way

An interactive restaurant ordering platform where customers **build their food layer by layer**,
watch it assemble on screen, and order it. The visual builder sits on top of a production-shaped
Laravel backend that owns pricing, rules, inventory, orders, payments, the kitchen workflow and
analytics.

| | |
|---|---|
| **Backend** | Laravel 12 · PHP 8.2 · MySQL / MariaDB (PostgreSQL compatible) · Sanctum · Reverb · queues |
| **Frontend** | React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · Motion · Zustand · React Router |
| **Realtime** | Laravel Reverb (Pusher protocol); automatic polling fallback |
| **Tests** | PHPUnit (61 tests) · Vitest (24 tests) · one shared pricing fixture used by both |


![STACK home — a burger assembles itself layer by layer](docs/screenshots/01-home.png)

## Screenshots

| Food builder (customised) | Drag-to-reorder layers |
|---|---|
| ![Builder](docs/screenshots/05-builder-customised.png) | ![Layers](docs/screenshots/06-builder-layers.png) |
| **Review step: nutrition & allergens** | **Live order tracking** |
| ![Review](docs/screenshots/07-builder-review.png) | ![Tracking](docs/screenshots/10-order-tracking.png) |
| **Kitchen display (realtime)** | **Admin analytics** |
| ![Kitchen](docs/screenshots/14-kitchen.png) | ![Dashboard](docs/screenshots/15-admin-dashboard.png) |
| **Composition editor with live preview** | **Ingredient visual & animation editor** |
| ![Composition editor](docs/screenshots/16-admin-composition-editor.png) | ![Visual editor](docs/screenshots/17-admin-visual-editor.png) |
| **Arabic / RTL** | **Menu** |
| ![Arabic](docs/screenshots/13-arabic-builder.png) | ![Menu](docs/screenshots/02-menu.png) |

<p align="center">
  <img src="docs/screenshots/11-mobile-builder.png" width="260" alt="Mobile builder" />
  <img src="docs/screenshots/12-mobile-home.png" width="260" alt="Mobile home" />
</p>

---


## What's in the box

**Customer experience**
- Animated home page hero: a real burger from the live menu assembles itself, layer by layer.
- Menu with categories, typo-tolerant search, dietary and allergen filters, calorie limits and sorting.
- **Food builder** with progressive steps (Base → Protein → Cheese → Toppings → Sauce → Extras →
  Review), a build timeline, a live 3D-style turntable visual (drag, arrow keys or buttons to
  rotate), spring-animated add/remove/reorder, quantity-driven thickness, instant price and
  calories, allergen warnings, rule messages, *Surprise me*, chef's builds, *Start over*,
  drag-to-reorder layers, notes, share links and saved creations.
- Combos (meals) where every component is customisable.
- Server-priced cart with edit, duplicate, save-for-later, coupons and clear handling of items that
  can no longer be made.
- Checkout for delivery, pickup or dine-in (QR tables), ASAP or scheduled, cash or Stripe Checkout,
  with idempotent order submission.
- Live order tracking (Reverb), receipts, re-order, reviews (verified purchasers only).
- Accounts: profile, notification preferences, addresses, order history, favourites, saved
  creations, notifications, data export and account deletion.
- English and Arabic with full RTL, dark mode, reduced-motion support and keyboard access.

**Restaurant side**
- Kitchen display (New → Preparing → Ready → Completed) with live updates, exact build
  instructions, timers, priority, printable tickets and an optional chime.
- Driver app for assigned deliveries.
- Admin: analytics dashboard (revenue, AOV, funnel, cart abandonment, most added/removed
  ingredients, profitable extras, popular builds, alerts), orders, product and builder editor
  with live **composition preview**, ingredient visual and animation editor, stock with movement
  history, categories, coupons, customers, staff and roles, settings (hours, special days, zones,
  tax, branding, QR tables), audit log, support inbox and CSV exports.

See **[ARCHITECTURE.md](ARCHITECTURE.md)**, **[BUILDER.md](BUILDER.md)**, **[API.md](API.md)**,
**[DATABASE.md](DATABASE.md)**, **[TESTING.md](TESTING.md)** and **[DEPLOYMENT.md](DEPLOYMENT.md)**.

---

## Requirements

- PHP 8.2+ with `pdo_mysql`, `gd` (with WebP), `mbstring`, `intl` (recommended), `bcmath`, `fileinfo`
- Composer 2
- Node.js 20+ (22 recommended)
- MySQL 8 / MariaDB 10.6+ (PostgreSQL 14+ also works)
- Optional: Redis (recommended in production), Stripe account

## Local setup

```bash
# 1. Backend
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan reverb:install   # optional: fills REVERB_* keys (or set them by hand)

# Create the database (MySQL example) and run migrations + demo seed
mysql -uroot -e "CREATE DATABASE stack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan migrate --seed
php artisan storage:link

# 2. Frontend
cd ../frontend
npm install

# 3. Run everything (API :8100, queue worker, Reverb :8180, Vite :5180)
cd ../backend
composer dev
```

Open **http://localhost:5180**.

If you prefer separate terminals:

```bash
php artisan serve --port=8100        # API + SEO shell
php artisan queue:work               # notifications, broadcasts, data exports
php artisan reverb:start --port=8180 # websockets (optional; tracking falls back to polling)
npm --prefix ../frontend run dev     # storefront, kitchen, admin
```

### Demo accounts

Password for all: **`password`** (change with `SEED_ADMIN_PASSWORD` before seeding).

| Role | Email | Lands on |
|---|---|---|
| Admin | `admin@stack.test` | `/admin` |
| Manager | `manager@stack.test` | `/admin` (no staff/settings) |
| Kitchen | `kitchen@stack.test` | `/kitchen` |
| Driver | `driver@stack.test` | `/driver` |
| Customer | `rami@example.com`, `lina@example.com` | `/account` |

Demo coupons: `WELCOME10` (10 % first order, max $5), `STACK5` ($5 off $25+), `FREEDEL`,
`AVOFREE` (free extra avocado), `SHAKE2` (buy one shake get one), `SUMMER20` (expired, for testing).

Dine-in: open **Admin → Settings → Tables & QR**, print a code, and scan it (or visit `/t/{token}`).

### The 60-second demo

1. Open the home page and watch the burger assemble.
2. Click **Build your burger**.
3. Add cheddar; it drops in. Add another; the burger gets taller.
4. Remove tomato; it lifts away and the stack settles.
5. Open **Layers** and drag the lettuce under the patty.
6. Watch price and calories count up and down. Add to cart; it flies to the cart icon.
7. Check out (cash, pickup).
8. In another window sign in as `kitchen@stack.test`, open `/kitchen` and see the order arrive.
   Accept → Start preparing → Mark ready.
9. The customer's tracking page updates live.

## Environment variables

Every variable is documented inline in [`backend/.env.example`](backend/.env.example).
Production values are covered in [DEPLOYMENT.md](DEPLOYMENT.md#environment). The frontend reads
only optional `VITE_API_URL` (leave empty when the API is served from the same origin).

## Testing

```bash
cd backend && php artisan test      # 61 tests (in-memory SQLite)
cd frontend && npm test             # 24 tests (Vitest + Testing Library)
cd frontend && npm run typecheck    # strict TypeScript
```

See [TESTING.md](TESTING.md).

## Building for production

```bash
cd frontend && npm ci && npm run build   # outputs to backend/public/app
```

Laravel then serves the SPA for every storefront URL with per-page SEO tags injected
server-side. See [DEPLOYMENT.md](DEPLOYMENT.md) for Docker and bare-metal setups.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Invalid default value for 'placed_at'` during migrate | You're on an old migration copy; MariaDB needs `useCurrent()` on non-null timestamps (already applied in this repo). Run `php artisan migrate:fresh --seed`. |
| Tracking page says "Updating every few seconds" | Reverb isn't running or reachable. Start `php artisan reverb:start --port=8180`; polling keeps everything working meanwhile. |
| Kitchen doesn't receive orders live | Broadcasts are queued: make sure `php artisan queue:work` is running. |
| Uploaded images 404 | Run `php artisan storage:link`. |
| "Restaurant is not configured" (503) | Seed the database (`php artisan db:seed`) or create a restaurant. |
| Prices look stale after editing in admin | Catalog caches are version-stamped and bumped on every admin change; if you edit the DB by hand, run `php artisan cache:clear`. |
| Stripe isn't offered at checkout | Set both `STRIPE_SECRET` and `STRIPE_WEBHOOK_SECRET`; the gateway only appears when fully configured. |
| Dev server memory pressure on small machines | Run the four processes separately and skip Reverb; the app degrades gracefully to polling. |

## Project layout

```
backend/                 Laravel API, SEO shell, queues, broadcasting
  app/Services/Builder   Food Composition Engine (resolver, catalog cache, menu, sync)
  app/Services/Ordering  Cart, checkout calculator, orders, status machine, inventory
  app/Services/Pricing   Coupons, totals (tax)
  app/Services/Payments  Gateway contract, cash, Stripe
  app/Services/Seo       SEO metadata, OG image renderer
frontend/                React SPA (storefront, builder, kitchen, driver, admin)
  src/builder            TypeScript port of the engine (+ tests)
  src/food               Visual renderer (SVG turntable, layouts, animations)
  src/features           builder · cart · kitchen · admin
shared/fixtures          Pricing cases shared by both test suites
docker/                  Production images and config
```
