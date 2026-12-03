# Deployment

STACK runs as:

1. **PHP-FPM app**: Laravel API, SEO shell, built SPA in `public/app`.
2. **Web server**: nginx serving `public/`, proxying PHP.
3. **Queue worker**: broadcasts, notifications, data exports.
4. **Scheduler**: `schedule:work` (or cron).
5. **Reverb**: websockets (optional; the app falls back to polling).
6. **MySQL 8 / MariaDB 10.6+** (PostgreSQL 14+ also works) and **Redis 7**.

## Option A — Docker Compose

```bash
cp backend/.env.example backend/.env       # then edit (see Environment below)
export DB_PASSWORD=… DB_ROOT_PASSWORD=…
docker compose build
docker compose up -d
docker compose exec app php artisan key:generate --force   # first deploy only, then copy APP_KEY into .env
docker compose exec app php artisan migrate --force
docker compose exec app php artisan db:seed --force        # optional demo data
```

Images (multi-stage `docker/Dockerfile`):
- `app`: PHP 8.2-FPM with pdo_mysql, gd (WebP/JPEG/FreeType), intl, bcmath, opcache, pcntl, redis.
  The frontend is built with Node 22 into `public/app` and Composer dependencies are installed
  without dev packages. The entrypoint warms config, route, view and event caches in production;
  **migrations are never run automatically**.
- `web`: nginx with `public/`, long-cache headers for hashed assets, gzip, security headers, and
  a `ws.*` server block proxying to Reverb.

`queue`, `scheduler` and `reverb` reuse the `app` image with different commands. Uploads persist
in the `storage` volume and are mounted read-only into `web`.

### Why websockets use their own host name
Reverb's protocol path is `/app/{key}`, and the SPA's assets live under `/app/assets`. Rather
than fragile path rules, Reverb is served on `ws.your-domain` (or a separate port). Set:

```
REVERB_HOST=ws.your-domain.com
REVERB_PORT=443
REVERB_SCHEME=https
```

## Option B — Bare metal (Ubuntu + nginx + PHP-FPM)

```bash
# Code
git clone … /var/www/stack && cd /var/www/stack
cd backend && composer install --no-dev --optimize-autoloader
cp .env.example .env && php artisan key:generate
php artisan migrate --force
php artisan storage:link
cd ../frontend && npm ci && npm run build      # → backend/public/app

# Caches (repeat on every deploy)
cd ../backend
php artisan config:cache && php artisan route:cache && php artisan view:cache && php artisan event:cache
```

Point nginx's `root` at `/var/www/stack/backend/public` (use `docker/nginx/default.conf` as a template).

**Supervisor** (`/etc/supervisor/conf.d/stack.conf`):

```ini
[program:stack-queue]
command=php /var/www/stack/backend/artisan queue:work redis --sleep=1 --tries=3 --max-time=3600
numprocs=2
process_name=%(program_name)s_%(process_num)02d
autostart=true
autorestart=true
user=www-data
stopwaitsecs=3600

[program:stack-reverb]
command=php /var/www/stack/backend/artisan reverb:start --host=127.0.0.1 --port=8080
autostart=true
autorestart=true
user=www-data
```

**Cron** for the scheduler:

```
* * * * * www-data php /var/www/stack/backend/artisan schedule:run >> /dev/null 2>&1
```

After each deploy: `php artisan queue:restart` and `php artisan reverb:restart`.

## Environment

All variables are documented in `backend/.env.example`. Production values:

| Variable | Production value / notes |
|---|---|
| `APP_ENV` | `production` |
| `APP_DEBUG` | `false` (errors then return a generic message; details go to the log) |
| `APP_KEY` | generated once, kept secret, identical across all containers |
| `APP_URL` | public URL, e.g. `https://stack.example.com` (used in OG image URLs) |
| `FRONTEND_URL` | same as `APP_URL` when Laravel serves the SPA; used for email links, Stripe redirects and the sitemap |
| `LOG_STACK` | `daily` or `stderr` (containers); `LOG_LEVEL=warning` |
| `DB_*` | dedicated user with least privilege |
| `CACHE_STORE`, `QUEUE_CONNECTION`, `SESSION_DRIVER` | `redis` |
| `REDIS_HOST`, `REDIS_PASSWORD` | |
| `BROADCAST_CONNECTION` | `reverb` (or `log` to disable realtime; clients poll) |
| `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET` | random; the key is public, the secret is not |
| `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME` | what **browsers** connect to (e.g. `ws.example.com`, `443`, `https`) |
| `REVERB_SERVER_HOST`, `REVERB_SERVER_PORT` | where the Reverb process listens (`0.0.0.0`, `8080`) |
| `MAIL_*` | SMTP / SES / Postmark credentials; `MAIL_FROM_ADDRESS` |
| `STRIPE_SECRET`, `STRIPE_WEBHOOK_SECRET` | both required for card payments to appear |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | optional WhatsApp Cloud API notifications |
| `SENTRY_LARAVEL_DSN` | optional; install `sentry/sentry-laravel` to activate |
| `STACK_RESTAURANT` | slug of the restaurant to serve (defaults to the first) |
| `SANCTUM_STATEFUL_DOMAINS` | only needed if you switch the SPA to cookie auth |
| `SEED_ADMIN_PASSWORD` | demo seed only; **never seed demo data in production** unless intended |

Frontend build-time: `VITE_API_URL` only when the API is on a different origin (then also
configure CORS in `config/cors.php`).

## Stripe

1. Set `STRIPE_SECRET` and `STRIPE_WEBHOOK_SECRET`.
2. In the Stripe dashboard add a webhook endpoint:
   `https://your-domain/api/v1/webhooks/payments/stripe` with events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
3. Orders are marked paid **only** by verified webhooks (HMAC-SHA256, 5-minute tolerance,
   de-duplicated by event id).

## TLS & security checklist

- [ ] HTTPS everywhere (HSTS is sent automatically on secure requests); terminate TLS at nginx or a load balancer (`trustProxies` is enabled)
- [ ] `APP_DEBUG=false`, unique `APP_KEY`, strong DB/Redis passwords
- [ ] `.env` is never committed (it's in `.gitignore`) and readable only by the app user
- [ ] `storage/` and `bootstrap/cache/` writable by the app user only
- [ ] Rate limits active (Redis-backed in production)
- [ ] Rotate the seeded demo passwords or don't seed demo users
- [ ] Back up and test restores (below)
- [ ] Monitor `http.slow_request`, failed jobs (`php artisan queue:failed`) and payment failures

## Backups

| What | How | Retention |
|---|---|---|
| Database | `mysqldump --single-transaction --routines --triggers stack \| gzip > stack-$(date +%F-%H%M).sql.gz` hourly, plus a nightly copy to off-site object storage (encrypted) | 48 hourly · 30 daily · 12 monthly |
| Media | sync `backend/storage/app/public` (uploads, generated variants) to object storage nightly (`rclone sync` / `aws s3 sync`) | versioned bucket, 30 days |
| Config | store production `.env` in a secrets manager, not in backups | — |

Generated files (`storage/app/public/og/*`) can be regenerated and may be skipped.

### Restore procedure

1. Put the site in maintenance mode: `php artisan down`.
2. Restore the database: `gunzip -c stack-YYYY-MM-DD-HHMM.sql.gz | mysql stack`.
3. Restore media to `storage/app/public`; run `php artisan storage:link`.
4. `php artisan migrate --force` (applies any newer migrations), `php artisan cache:clear`.
5. `php artisan queue:restart`, then `php artisan up`.
6. Verify: place a test pickup order, check it appears in the kitchen, and check yesterday's
   orders render from their snapshots.

Practise the restore quarterly on a staging copy.

## Scaling notes

- The PHP app is stateless (sessions, cache and queue in Redis), so add `app` replicas behind the
  load balancer.
- Run several queue workers. Reverb scales horizontally with Redis pub/sub (`REVERB_SCALING_ENABLED=true`).
- Catalog reads are cached per version; the hot write path (order placement) locks only the rows
  it needs.
- Serve `/app/assets/*` and `/storage/*` through a CDN; all assets are content-hashed.
