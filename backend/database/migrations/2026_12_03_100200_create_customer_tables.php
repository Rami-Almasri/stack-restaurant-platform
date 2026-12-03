<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('addresses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('label', 20)->default('home'); // home | work | other
            $table->string('recipient_name');
            $table->string('phone', 32);
            $table->string('line1');
            $table->string('building', 64)->nullable();
            $table->string('floor', 16)->nullable();
            $table->string('apartment', 32)->nullable();
            $table->string('city', 96)->nullable();
            $table->string('notes', 500)->nullable();
            $table->string('delivery_instructions', 500)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->boolean('is_default')->default(false);
            $table->timestamps();
        });

        // Saved custom creations: favourites ("Friday Burger") and share links.
        Schema::create('saved_builds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->json('configuration');
            $table->string('share_token', 24)->unique();
            $table->boolean('is_favorite')->default(false);
            $table->unsignedInteger('views')->default(0);
            $table->timestamps();
            $table->index(['user_id', 'is_favorite']);
        });

        Schema::create('favorites', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->primary(['user_id', 'product_id']);
        });

        Schema::create('carts', function (Blueprint $table) {
            $table->id();
            $table->uuid('token')->unique();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('coupon_code', 40)->nullable();
            $table->timestamp('converted_at')->nullable(); // set when an order is placed
            $table->timestamps();
            $table->index(['converted_at', 'updated_at']);
        });

        Schema::create('cart_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cart_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('quantity')->default(1);
            $table->json('configuration');
            $table->string('notes', 300)->nullable();
            $table->boolean('saved_for_later')->default(false);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cart_items');
        Schema::dropIfExists('carts');
        Schema::dropIfExists('favorites');
        Schema::dropIfExists('saved_builds');
        Schema::dropIfExists('addresses');
    }
};
