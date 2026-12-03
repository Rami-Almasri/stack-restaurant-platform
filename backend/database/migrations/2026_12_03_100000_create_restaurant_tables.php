<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Restaurant domain: the restaurant itself, its opening hours, delivery zones and dine-in tables.
 * Every catalog/order row is scoped by restaurant_id so a future multi-branch setup only needs
 * branch selection, not a schema rewrite.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('restaurants', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->json('tagline')->nullable();
            $table->json('description')->nullable();
            $table->string('logo_path')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->string('default_locale', 5)->default('en');
            $table->string('timezone', 64)->default('UTC');
            $table->string('phone', 32)->nullable();
            $table->string('email')->nullable();
            $table->string('address')->nullable();
            $table->string('city')->nullable();
            $table->string('country', 2)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            // Tax: rate in basis points (1000 = 10.00 %) to keep integer arithmetic.
            $table->unsignedInteger('tax_rate_bps')->default(0);
            $table->boolean('tax_inclusive')->default(false);
            $table->boolean('tax_on_delivery')->default(false);
            $table->boolean('delivery_enabled')->default(true);
            $table->boolean('pickup_enabled')->default(true);
            $table->boolean('dine_in_enabled')->default(false);
            $table->unsignedInteger('min_order_amount')->default(0);
            $table->unsignedInteger('prep_time_minutes')->default(15);
            $table->unsignedInteger('delivery_time_minutes')->default(25);
            $table->boolean('scheduling_enabled')->default(true);
            $table->unsignedSmallInteger('max_schedule_days')->default(3);
            $table->boolean('accepting_orders')->default(true);
            $table->json('branding')->nullable();   // colors, radius, font, logo, favicon
            $table->json('social')->nullable();
            $table->json('settings')->nullable();   // misc feature flags
            $table->timestamps();
        });

        Schema::create('opening_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('day_of_week'); // 0 = Sunday … 6 = Saturday
            $table->time('opens_at')->nullable();
            $table->time('closes_at')->nullable();     // may be < opens_at for past-midnight
            $table->boolean('is_closed')->default(false);
            $table->unique(['restaurant_id', 'day_of_week']);
        });

        Schema::create('special_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->time('opens_at')->nullable();
            $table->time('closes_at')->nullable();
            $table->boolean('is_closed')->default(true);
            $table->string('note')->nullable();
            $table->unique(['restaurant_id', 'date']);
        });

        Schema::create('delivery_zones', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedInteger('fee');
            $table->unsignedInteger('min_order_amount')->default(0);
            $table->unsignedInteger('free_delivery_over')->nullable();
            // Distance ring around the restaurant. A provider-agnostic polygon can be added later.
            $table->decimal('max_distance_km', 6, 2)->nullable();
            $table->unsignedSmallInteger('extra_minutes')->default(0);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('dining_tables', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('number', 16);
            $table->string('label')->nullable();
            $table->string('qr_token', 40)->unique();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['restaurant_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('dining_tables');
        Schema::dropIfExists('delivery_zones');
        Schema::dropIfExists('special_hours');
        Schema::dropIfExists('opening_hours');
        Schema::dropIfExists('restaurants');
    }
};
