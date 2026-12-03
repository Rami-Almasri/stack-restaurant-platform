#!/bin/sh
# Warm Laravel caches on container start. Migrations are run explicitly (see DEPLOYMENT.md),
# never automatically, so a bad deploy can't alter production data unattended.
set -e
php artisan storage:link >/dev/null 2>&1 || true
if [ "$APP_ENV" = "production" ]; then
  php artisan config:cache
  php artisan route:cache
  php artisan view:cache
  php artisan event:cache
fi
exec "$@"
