<?php

use App\Http\Controllers\WebController;
use Illuminate\Support\Facades\Route;

Route::get('sitemap.xml', [WebController::class, 'sitemap']);
Route::get('robots.txt', [WebController::class, 'robots']);
Route::get('og-default.png', [WebController::class, 'defaultImage']);
Route::get('og/builds/{token}.png', [WebController::class, 'buildImage'])->where('token', '[a-z0-9]+');
Route::get('privacy/exports/{dataRequest}', [WebController::class, 'downloadExport'])->name('privacy.export.download');

// Everything else is the storefront SPA (with server-injected SEO tags).
Route::get('/{path?}', [WebController::class, 'spa'])
    ->where('path', '^(?!api/|storage/|up$|build/assets/|app/assets/).*$');
