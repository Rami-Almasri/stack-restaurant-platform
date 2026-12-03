<?php

return [
    // Slug of the restaurant this deployment serves (null = first restaurant).
    'restaurant' => env('STACK_RESTAURANT'),

    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5180'),

    // Path to the built SPA index.html served (with SEO tags injected) by Laravel in production.
    'spa_index' => env('SPA_INDEX_PATH', public_path('app/index.html')),

    'supported_locales' => ['en', 'ar'],

    'analytics' => [
        // Events accepted by POST /api/v1/analytics/events. Anything else is dropped.
        'allowed_events' => [
            'page_view', 'builder_opened', 'ingredient_added', 'ingredient_removed', 'ingredient_quantity_changed',
            'ingredient_reordered', 'preset_applied', 'surprise_me', 'builder_completed', 'builder_abandoned',
            'add_to_cart', 'checkout_started', 'order_completed', 'build_shared', 'search',
        ],
        'retention_days' => 400,
    ],

    'cart_abandonment_minutes' => 60,
];
