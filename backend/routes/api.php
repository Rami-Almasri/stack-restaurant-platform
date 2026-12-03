<?php

use App\Http\Controllers\Admin;
use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BuildController;
use App\Http\Controllers\Api\CartController;
use App\Http\Controllers\Api\EngagementController;
use App\Http\Controllers\Api\MenuController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\RestaurantController;
use App\Http\Controllers\Staff\DriverController;
use App\Http\Controllers\Staff\KitchenController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| STACK API v1  — see API.md
|--------------------------------------------------------------------------
| Public storefront → /api/v1/*
| Customer account  → /api/v1/me/*            (auth:sanctum)
| Staff             → /api/v1/kitchen, /driver (auth:sanctum + permission)
| Admin             → /api/v1/admin/*         (auth:sanctum + staff + permission)
*/

Route::prefix('v1')->middleware('throttle:api')->group(function () {

    // ── Storefront ──────────────────────────────────────────────────────────────────
    Route::get('restaurant', [RestaurantController::class, 'show']);
    Route::get('seo', [\App\Http\Controllers\WebController::class, 'seo']);
    Route::get('content/faq', [\App\Http\Controllers\WebController::class, 'faq']);
    Route::get('allergens', [RestaurantController::class, 'allergens']);
    Route::get('offers', [RestaurantController::class, 'offers']);
    Route::get('tables/{token}', [RestaurantController::class, 'table']);

    Route::get('categories', [MenuController::class, 'categories']);
    Route::get('products', [MenuController::class, 'index']);
    Route::get('search', [MenuController::class, 'search']);
    Route::get('products/{slug}', [MenuController::class, 'show']);
    Route::get('products/{slug}/builder', [MenuController::class, 'builder']);
    Route::get('products/{slug}/reviews', [MenuController::class, 'reviews']);

    Route::post('builder/price', [BuildController::class, 'price']);
    Route::post('builds', [BuildController::class, 'store'])->middleware('throttle:public-write');
    Route::get('builds/{token}', [BuildController::class, 'show']);

    // ── Cart (guest token in X-Cart-Token, or signed-in customer) ──────────────────
    Route::get('cart', [CartController::class, 'show']);
    Route::post('cart/items', [CartController::class, 'store']);
    Route::patch('cart/items/{item}', [CartController::class, 'update']);
    Route::delete('cart/items/{item}', [CartController::class, 'destroy']);
    Route::post('cart/items/{item}/duplicate', [CartController::class, 'duplicate']);
    Route::post('cart/quote', [CartController::class, 'quote']);
    Route::post('cart/coupon', [CartController::class, 'applyCoupon'])->middleware('throttle:coupons');
    Route::delete('cart/coupon', [CartController::class, 'removeCoupon']);
    Route::post('coupons/validate', [CartController::class, 'applyCoupon'])->middleware('throttle:coupons');

    // ── Orders ──────────────────────────────────────────────────────────────────────
    Route::post('orders', [OrderController::class, 'store'])->middleware('throttle:orders');
    Route::get('orders/track/{token}', [OrderController::class, 'track']);
    Route::post('orders/track/{token}/pay', [OrderController::class, 'pay'])->middleware('throttle:orders');

    // ── Misc ────────────────────────────────────────────────────────────────────────
    Route::post('contact', [EngagementController::class, 'contact'])->middleware('throttle:public-write');
    Route::post('analytics/events', [EngagementController::class, 'analytics'])->middleware('throttle:analytics');
    Route::post('webhooks/payments/{provider}', [EngagementController::class, 'webhook'])
        ->withoutMiddleware('throttle:api')->name('payments.webhook');

    // ── Auth ────────────────────────────────────────────────────────────────────────
    Route::prefix('auth')->group(function () {
        Route::post('register', [AuthController::class, 'register'])->middleware('throttle:auth');
        Route::post('login', [AuthController::class, 'login'])->middleware('throttle:auth');
        Route::post('forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
        Route::post('reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:password-reset');
        Route::get('email/verify/{id}/{hash}', [AuthController::class, 'verify'])->name('verification.verify');

        Route::middleware('auth:sanctum')->group(function () {
            Route::post('logout', [AuthController::class, 'logout']);
            Route::get('me', [AuthController::class, 'me']);
            Route::patch('me', [AuthController::class, 'update']);
            Route::put('password', [AuthController::class, 'changePassword']);
            Route::post('email/verification-notification', [AuthController::class, 'sendVerification'])->middleware('throttle:password-reset');
        });
    });

    // ── Customer account ────────────────────────────────────────────────────────────
    Route::middleware('auth:sanctum')->prefix('me')->group(function () {
        Route::get('orders', [OrderController::class, 'index']);
        Route::get('orders/{order}', [OrderController::class, 'show']);
        Route::post('orders/{order}/cancel', [OrderController::class, 'cancel']);
        Route::post('orders/{order}/reorder', [OrderController::class, 'reorder']);

        Route::get('addresses', [AccountController::class, 'addresses']);
        Route::post('addresses', [AccountController::class, 'storeAddress']);
        Route::patch('addresses/{address}', [AccountController::class, 'updateAddress']);
        Route::delete('addresses/{address}', [AccountController::class, 'destroyAddress']);

        Route::get('favorites', [AccountController::class, 'favorites']);
        Route::post('favorites/{product}', [AccountController::class, 'toggleFavorite']);

        Route::get('builds', [AccountController::class, 'builds']);
        Route::post('builds', [AccountController::class, 'storeBuild']);
        Route::patch('builds/{build}', [AccountController::class, 'updateBuild']);
        Route::delete('builds/{build}', [AccountController::class, 'destroyBuild']);

        Route::get('notifications', [AccountController::class, 'notifications']);
        Route::post('notifications/read', [AccountController::class, 'readNotifications']);

        Route::post('reviews/{product}', [EngagementController::class, 'storeReview']);

        Route::post('privacy/export', [AccountController::class, 'requestExport'])->middleware('throttle:password-reset');
        Route::delete('privacy/account', [AccountController::class, 'deleteAccount']);
    });

    // ── Staff: kitchen + driver ─────────────────────────────────────────────────────
    Route::middleware(['auth:sanctum', 'staff'])->group(function () {
        Route::get('kitchen/orders', [KitchenController::class, 'index'])->middleware('can:kitchen.view');
        Route::patch('kitchen/orders/{order}/status', [KitchenController::class, 'updateStatus'])->middleware('can:orders.update_status');

        Route::get('driver/orders', [DriverController::class, 'index'])->middleware('can:delivery.view');
        Route::patch('driver/orders/{order}/status', [DriverController::class, 'updateStatus'])->middleware('can:delivery.view');
    });

    // ── Admin ───────────────────────────────────────────────────────────────────────
    Route::middleware(['auth:sanctum', 'staff'])->prefix('admin')->group(function () {
        Route::middleware('can:dashboard.view')->group(function () {
            Route::get('dashboard', [Admin\DashboardController::class, 'index']);
            Route::get('reports/sales', [Admin\DashboardController::class, 'sales']);
            Route::get('reports/also-ordered/{product}', [Admin\DashboardController::class, 'alsoOrdered']);
        });
        Route::get('reports/export/{report}', [Admin\DashboardController::class, 'export'])->middleware('can:reports.export');

        Route::middleware('can:orders.view')->group(function () {
            Route::get('orders', [Admin\OrderController::class, 'index']);
            Route::get('orders/{order}', [Admin\OrderController::class, 'show']);
            Route::get('orders/{order}/receipt', [Admin\OrderController::class, 'receipt']);
            Route::get('drivers', [Admin\OrderController::class, 'drivers']);
        });
        Route::patch('orders/{order}', [Admin\OrderController::class, 'update'])->middleware('can:orders.manage');
        Route::patch('orders/{order}/status', [Admin\OrderController::class, 'updateStatus'])->middleware('can:orders.update_status');

        Route::middleware('can:catalog.view')->group(function () {
            Route::get('categories', [Admin\CategoryController::class, 'index']);
            Route::get('products', [Admin\ProductController::class, 'index']);
            Route::get('products/{product}', [Admin\ProductController::class, 'show']);
        });
        Route::get('ingredients', [Admin\IngredientController::class, 'index'])->middleware('can:inventory.view');
        Route::get('ingredients/{ingredient}/movements', [Admin\IngredientController::class, 'movements'])->middleware('can:inventory.view');
        // Fine-grained checks (catalog vs pricing vs inventory) happen inside the controller.
        Route::patch('ingredients/{ingredient}', [Admin\IngredientController::class, 'update'])->middleware('can:inventory.manage');
        Route::post('ingredients/{ingredient}/stock', [Admin\IngredientController::class, 'adjustStock'])->middleware('can:inventory.manage');

        Route::middleware('can:catalog.manage')->group(function () {
            Route::post('categories', [Admin\CategoryController::class, 'store']);
            Route::post('categories/reorder', [Admin\CategoryController::class, 'reorder']);
            Route::patch('categories/{category}', [Admin\CategoryController::class, 'update']);
            Route::delete('categories/{category}', [Admin\CategoryController::class, 'destroy']);

            Route::post('ingredients', [Admin\IngredientController::class, 'store']);
            Route::delete('ingredients/{ingredient}', [Admin\IngredientController::class, 'destroy']);

            Route::post('products', [Admin\ProductController::class, 'store']);
            Route::post('products/bulk', [Admin\ProductController::class, 'bulk']);
            Route::patch('products/{product}', [Admin\ProductController::class, 'update']);
            Route::delete('products/{product}', [Admin\ProductController::class, 'destroy']);
            Route::put('products/{product}/builder', [Admin\ProductController::class, 'syncBuilder']);

            Route::post('uploads', [Admin\SettingsController::class, 'upload']);
        });

        Route::middleware('can:coupons.manage')->group(function () {
            Route::get('coupons', [Admin\CouponController::class, 'index']);
            Route::post('coupons', [Admin\CouponController::class, 'store']);
            Route::patch('coupons/{coupon}', [Admin\CouponController::class, 'update']);
            Route::delete('coupons/{coupon}', [Admin\CouponController::class, 'destroy']);
        });

        Route::get('customers', [Admin\PeopleController::class, 'customers'])->middleware('can:customers.view');
        Route::get('messages', [Admin\PeopleController::class, 'messages'])->middleware('can:customers.view');
        Route::post('messages/{message}/resolve', [Admin\PeopleController::class, 'resolveMessage'])->middleware('can:customers.view');
        Route::get('audit', [Admin\PeopleController::class, 'audit'])->middleware('can:audit.view');
        Route::get('notifications', [Admin\PeopleController::class, 'notifications']);
        Route::post('notifications/read', [Admin\PeopleController::class, 'readNotifications']);

        Route::middleware('can:staff.manage')->group(function () {
            Route::get('staff', [Admin\PeopleController::class, 'staff']);
            Route::post('staff', [Admin\PeopleController::class, 'storeStaff']);
            Route::patch('staff/{user}', [Admin\PeopleController::class, 'updateStaff']);
            Route::delete('staff/{user}', [Admin\PeopleController::class, 'destroyStaff']);
        });

        Route::middleware('can:settings.manage')->group(function () {
            Route::get('settings', [Admin\SettingsController::class, 'show']);
            Route::patch('settings', [Admin\SettingsController::class, 'update']);
            Route::put('settings/hours', [Admin\SettingsController::class, 'updateHours']);
            Route::put('settings/zones', [Admin\SettingsController::class, 'syncZones']);
            Route::post('settings/tables', [Admin\SettingsController::class, 'storeTable']);
            Route::patch('settings/tables/{table}', [Admin\SettingsController::class, 'updateTable']);
            Route::delete('settings/tables/{table}', [Admin\SettingsController::class, 'destroyTable']);
        });
    });
});
