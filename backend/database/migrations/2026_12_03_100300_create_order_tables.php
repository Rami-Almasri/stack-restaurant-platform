<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Orders are historical records: every price/name needed to display, cook, refund or analyse an
 * order is copied onto the order rows. Catalog FKs are nullable + nullOnDelete so catalog edits
 * or deletions never rewrite history.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('coupons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->string('code', 40);
            $table->json('description')->nullable();
            // percent | fixed | free_delivery | free_ingredient | bxgy
            $table->string('type', 20);
            $table->unsignedInteger('value')->default(0);        // percent: bps (1000 = 10 %), fixed: minor units
            $table->unsignedInteger('max_discount')->nullable();
            $table->unsignedInteger('min_order_amount')->default(0);
            $table->foreignId('free_ingredient_id')->nullable()->constrained('ingredients')->nullOnDelete();
            $table->unsignedSmallInteger('buy_quantity')->nullable();
            $table->unsignedSmallInteger('get_quantity')->nullable();
            $table->json('eligible_product_ids')->nullable();
            $table->json('eligible_category_ids')->nullable();
            $table->boolean('first_order_only')->default(false);
            $table->unsignedInteger('usage_limit')->nullable();
            $table->unsignedInteger('per_customer_limit')->nullable();
            $table->unsignedInteger('used_count')->default(0);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['restaurant_id', 'code']);
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('number', 20);                 // human readable, e.g. "1042"
            $table->uuid('tracking_token')->unique();      // guest-safe tracking/receipt link
            $table->string('idempotency_key', 80);
            $table->string('status', 20)->default('pending');
            $table->string('type', 10);                    // delivery | pickup | dine_in
            $table->string('priority', 10)->default('normal');
            $table->string('payment_method', 20);
            $table->string('payment_status', 20)->default('pending');
            $table->string('customer_name');
            $table->string('customer_phone', 32);
            $table->string('customer_email')->nullable();
            $table->json('delivery_address')->nullable(); // snapshot
            $table->foreignId('delivery_zone_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('dining_table_id')->nullable()->constrained()->nullOnDelete();
            $table->string('table_number', 16)->nullable();
            $table->foreignId('driver_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('coupon_id')->nullable()->constrained()->nullOnDelete();
            $table->string('coupon_code', 40)->nullable();
            $table->char('currency', 3);
            $table->unsignedInteger('subtotal');
            $table->unsignedInteger('discount_total')->default(0);
            $table->unsignedInteger('delivery_fee')->default(0);
            $table->unsignedInteger('tax_total')->default(0);
            $table->unsignedInteger('total');
            $table->json('pricing_breakdown')->nullable();
            $table->string('notes', 500)->nullable();          // customer-visible
            $table->text('internal_notes')->nullable();        // staff only – never in customer resources
            $table->timestamp('scheduled_for')->nullable();
            $table->timestamp('estimated_ready_at')->nullable();
            $table->timestamp('placed_at')->useCurrent();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamp('preparing_at')->nullable();
            $table->timestamp('ready_at')->nullable();
            $table->timestamp('dispatched_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->string('cancellation_reason')->nullable();
            $table->timestamps();

            $table->unique(['restaurant_id', 'number']);
            $table->unique(['restaurant_id', 'idempotency_key']);
            $table->index(['restaurant_id', 'status', 'placed_at']);
            $table->index(['user_id', 'placed_at']);
            $table->index(['driver_id', 'status']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->string('product_name');
            $table->string('product_slug');
            $table->unsignedInteger('product_config_version')->default(1);
            $table->unsignedInteger('base_price');
            $table->unsignedInteger('options_price');
            $table->unsignedInteger('unit_price');
            $table->unsignedSmallInteger('quantity');
            $table->unsignedInteger('line_total');
            $table->unsignedInteger('calories')->default(0);
            $table->json('configuration');  // input configuration (re-order / edit)
            $table->json('snapshot');       // fully resolved: names, prices, layers, visuals
            $table->string('notes', 300)->nullable();
            $table->timestamps();
        });

        // Normalised view of each item's customisation – powers analytics (most added/removed).
        Schema::create('order_item_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_item_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_option_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('ingredient_id')->nullable()->constrained()->nullOnDelete();
            $table->string('group_step', 20);
            $table->string('name');
            $table->unsignedSmallInteger('quantity');
            $table->unsignedSmallInteger('default_quantity');
            $table->unsignedInteger('unit_price');
            $table->unsignedInteger('total_price');
            $table->string('change', 10); // added | removed | extra | default | chosen
            $table->index(['ingredient_id', 'change']);
        });

        Schema::create('order_status_histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('from_status', 20)->nullable();
            $table->string('to_status', 20);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('note')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['order_id', 'created_at']);
        });

        Schema::create('coupon_redemptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('coupon_id')->constrained()->cascadeOnDelete();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('customer_phone', 32)->nullable();
            $table->unsignedInteger('amount');
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['coupon_id', 'order_id']);
            $table->index(['coupon_id', 'user_id']);
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('provider', 20);           // cash | stripe | …
            $table->string('provider_reference')->nullable();
            $table->unsignedInteger('amount');
            $table->char('currency', 3);
            $table->string('status', 20)->default('pending'); // pending | paid | failed | refunded
            $table->string('checkout_url', 2048)->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->unique(['provider', 'provider_reference']);
        });

        Schema::create('payment_webhook_events', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 20);
            $table->string('event_id');
            $table->string('type');
            $table->json('payload');
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
            $table->unique(['provider', 'event_id']);
        });

        Schema::create('reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('rating');
            $table->text('comment')->nullable();
            $table->boolean('is_published')->default(true);
            $table->timestamps();
            $table->unique(['user_id', 'product_id']);
            $table->index(['product_id', 'is_published']);
        });

        Schema::create('inventory_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ingredient_id')->constrained()->cascadeOnDelete();
            $table->integer('change');
            $table->integer('balance_after');
            $table->string('reason', 20); // order | restock | adjustment | waste | cancellation
            $table->string('note')->nullable();
            $table->foreignId('order_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['ingredient_id', 'created_at']);
        });
    }

    public function down(): void
    {
        foreach (['inventory_movements', 'reviews', 'payment_webhook_events', 'payments', 'coupon_redemptions',
            'order_status_histories', 'order_item_options', 'order_items', 'orders', 'coupons'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
