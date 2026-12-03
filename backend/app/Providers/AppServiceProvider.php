<?php

namespace App\Providers;

use App\Listeners\SendOrderNotifications;
use App\Models\Order;
use App\Models\User;
use App\Policies\OrderPolicy;
use App\Services\Restaurant\RestaurantContext;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(RestaurantContext::class);
    }

    public function boot(): void
    {
        // Surface N+1 queries during development without breaking pages.
        Model::preventLazyLoading(! $this->app->isProduction());
        Model::handleLazyLoadingViolationUsing(function (Model $model, string $relation) {
            Log::warning('eloquent.lazy_load', ['model' => $model::class, 'relation' => $relation]);
        });

        // Role → permission gates (single source: config/permissions.php).
        foreach (config('permissions.all') as $permission) {
            Gate::define($permission, fn (User $user) => $user->hasPermission($permission));
        }
        Gate::policy(Order::class, OrderPolicy::class);

        Event::subscribe(SendOrderNotifications::class);

        $this->rateLimiters();
    }

    private function rateLimiters(): void
    {
        $key = fn (Request $r) => $r->user()?->id ? 'u'.$r->user()->id : 'ip'.$r->ip();

        RateLimiter::for('api', fn (Request $r) => Limit::perMinute(180)->by($key($r)));
        RateLimiter::for('auth', fn (Request $r) => [
            Limit::perMinute(10)->by('ip'.$r->ip()),
            Limit::perMinute(5)->by('login'.strtolower((string) $r->input('email')).$r->ip()),
        ]);
        RateLimiter::for('password-reset', fn (Request $r) => Limit::perMinute(3)->by('pr'.strtolower((string) $r->input('email')).$r->ip()));
        RateLimiter::for('coupons', fn (Request $r) => Limit::perMinute(10)->by($key($r)));
        RateLimiter::for('orders', fn (Request $r) => Limit::perMinute(6)->by($key($r)));
        RateLimiter::for('analytics', fn (Request $r) => Limit::perMinute(60)->by($key($r)));
        RateLimiter::for('public-write', fn (Request $r) => Limit::perMinute(10)->by($key($r)));
    }
}
