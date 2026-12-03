# syntax=docker/dockerfile:1.7
# ── 1. Frontend build (outputs to backend/public/app) ──────────────────────────────────
FROM node:22-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci --no-audit --no-fund
COPY frontend ./frontend
COPY shared ./shared
RUN mkdir -p backend/public && cd frontend && npm run build

# ── 2. PHP dependencies ───────────────────────────────────────────────────────────────
FROM composer:2 AS vendor
WORKDIR /src
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-progress --optimize-autoloader

# ── 3. Runtime ────────────────────────────────────────────────────────────────────────
FROM php:8.2-fpm-alpine AS app
RUN apk add --no-cache icu-libs libpng libjpeg-turbo libwebp freetype libzip \
 && apk add --no-cache --virtual .build $PHPIZE_DEPS icu-dev libpng-dev libjpeg-turbo-dev libwebp-dev freetype-dev libzip-dev linux-headers \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j"$(nproc)" pdo_mysql gd intl bcmath opcache pcntl zip \
 && pecl install redis && docker-php-ext-enable redis \
 && apk del .build
COPY docker/php/php.ini /usr/local/etc/php/conf.d/zz-stack.ini
WORKDIR /var/www/html
COPY backend ./
COPY --from=vendor /src/vendor ./vendor
COPY --from=frontend /src/backend/public/app ./public/app
COPY docker/entrypoint.sh /usr/local/bin/stack-entrypoint
RUN chmod +x /usr/local/bin/stack-entrypoint \
 && rm -f .env \
 && php artisan package:discover --ansi \
 && chown -R www-data:www-data storage bootstrap/cache
USER www-data
ENTRYPOINT ["stack-entrypoint"]
CMD ["php-fpm"]

# ── 4. Web server image (static files from the app stage + nginx config) ─────────────────
FROM nginx:1.27-alpine AS web
COPY --from=app /var/www/html/public /var/www/html/public
RUN rm -f /var/www/html/public/storage && ln -s /var/www/html/storage/app/public /var/www/html/public/storage
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
