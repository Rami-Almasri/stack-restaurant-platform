<?php

/*
| Role → permission map. Enforced server-side through Gates registered in AppServiceProvider
| (Gate::define per permission) and used by policies and `can:` route middleware.
*/

$catalog = ['catalog.view', 'catalog.manage', 'pricing.manage'];
$orders = ['orders.view', 'orders.update_status', 'orders.manage'];

return [
    'all' => [
        'dashboard.view', 'reports.view', 'reports.export',
        'catalog.view', 'catalog.manage', 'pricing.manage',
        'inventory.view', 'inventory.manage',
        'orders.view', 'orders.update_status', 'orders.manage',
        'kitchen.view', 'delivery.view',
        'coupons.manage', 'customers.view', 'settings.manage', 'staff.manage', 'audit.view',
    ],

    'roles' => [
        'admin' => ['*'],
        'manager' => [
            'dashboard.view', 'reports.view', 'reports.export',
            ...$catalog, ...$orders,
            'inventory.view', 'inventory.manage', 'kitchen.view', 'delivery.view',
            'coupons.manage', 'customers.view', 'audit.view',
        ],
        // Kitchen staff: see and progress orders, toggle stock – never prices or catalog.
        'kitchen' => ['kitchen.view', 'orders.view', 'orders.update_status', 'inventory.view', 'inventory.manage'],
        // Drivers only see orders assigned to them (enforced in OrderPolicy).
        'driver' => ['delivery.view'],
        'customer' => [],
    ],
];
