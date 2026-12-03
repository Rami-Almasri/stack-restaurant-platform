<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Catalog + Food Composition Engine.
 *
 *  ingredients            – restaurant-wide library (price, nutrition, stock, visual + animation)
 *  products               – menu items; builder_template picks the composition logic
 *  product_option_groups  – a builder step with selection rules (min/max, required)
 *  product_options        – an ingredient (or plain choice like "Large") offered in a group, with
 *                           product-specific price, quantity limits and stack position
 *  product_option_rules   – cross-option rules: excludes / requires
 *  product_presets        – "Chef's build" configurations
 *  combo_slots            – combo products are composed of slots that each accept products
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->json('name');
            $table->string('slug');
            $table->json('description')->nullable();
            $table->string('image_path')->nullable();
            $table->string('icon', 32)->nullable();
            $table->unsignedSmallInteger('sort')->default(0);
            $table->boolean('is_active')->default(true);
            $table->json('seo')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['restaurant_id', 'slug']);
            $table->index(['restaurant_id', 'is_active', 'sort']);
        });

        Schema::create('allergens', function (Blueprint $table) {
            $table->id();
            $table->string('code', 32)->unique();
            $table->json('name');
            $table->string('icon', 32)->nullable();
        });

        Schema::create('ingredients', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->json('name');
            $table->string('slug');
            $table->json('description')->nullable();
            // bread | protein | cheese | vegetable | sauce | extra | base | topping | drink | side
            $table->string('kind', 20)->index();
            $table->unsignedInteger('price')->default(0);
            $table->unsignedInteger('calories')->default(0);
            $table->decimal('protein_g', 6, 1)->default(0);
            $table->decimal('carbs_g', 6, 1)->default(0);
            $table->decimal('fat_g', 6, 1)->default(0);
            $table->string('image_path')->nullable();
            $table->json('visual')->nullable();     // see BUILDER.md – shape, color, height, scale…
            $table->json('animation')->nullable();  // {preset, duration, delay, intensity}
            $table->json('dietary')->nullable();    // ["vegan","vegetarian","spicy",…]
            $table->boolean('is_available')->default(true);
            $table->boolean('track_stock')->default(false);
            $table->integer('stock_quantity')->default(0);   // portions
            $table->unsignedInteger('low_stock_threshold')->default(10);
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['restaurant_id', 'slug']);
        });

        Schema::create('allergen_ingredient', function (Blueprint $table) {
            $table->foreignId('allergen_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ingredient_id')->constrained()->cascadeOnDelete();
            $table->primary(['allergen_id', 'ingredient_id']);
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('restaurant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('category_id')->constrained()->restrictOnDelete();
            $table->json('name');
            $table->string('slug');
            $table->json('description')->nullable();
            $table->json('short_description')->nullable();
            $table->string('type', 10)->default('item');           // item | combo
            // burger | sandwich | wrap | pizza | salad | bowl | drink | dessert | side | none
            $table->string('builder_template', 20)->default('none');
            $table->unsignedInteger('base_price');
            $table->unsignedInteger('compare_at_price')->nullable(); // for combos: regular price
            $table->unsignedInteger('base_calories')->default(0);    // non-ingredient calories
            $table->string('image_path')->nullable();
            $table->unsignedSmallInteger('prep_time_minutes')->default(8);
            $table->boolean('is_customizable')->default(false);
            $table->boolean('is_active')->default(true);
            $table->boolean('is_featured')->default(false);
            $table->boolean('is_popular')->default(false);
            $table->boolean('is_new')->default(false);
            $table->json('dietary')->nullable();
            $table->timestamp('published_at')->nullable();           // scheduled publication
            $table->timestamp('unpublished_at')->nullable();
            $table->time('available_from')->nullable();              // daily window (restaurant tz)
            $table->time('available_until')->nullable();
            $table->json('available_days')->nullable();              // [0..6] or null = every day
            $table->decimal('rating_avg', 3, 2)->default(0);
            $table->unsignedInteger('rating_count')->default(0);
            $table->unsignedInteger('config_version')->default(1);   // bumped on builder changes
            $table->json('seo')->nullable();
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['restaurant_id', 'slug']);
            $table->index(['restaurant_id', 'is_active', 'category_id', 'sort']);
        });

        Schema::create('product_option_groups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->json('name');
            $table->json('description')->nullable();
            // base | size | protein | cheese | toppings | sauce | extras | preparation | drink | side
            $table->string('step', 20);
            $table->string('selection', 10)->default('multiple'); // single | multiple
            $table->unsignedSmallInteger('min_select')->default(0);
            $table->unsignedSmallInteger('max_select')->nullable();
            $table->unsignedSmallInteger('free_selections')->default(0); // first N extras free
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
            $table->index(['product_id', 'sort']);
        });

        Schema::create('product_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('group_id')->constrained('product_option_groups')->cascadeOnDelete();
            $table->foreignId('ingredient_id')->nullable()->constrained()->restrictOnDelete();
            $table->json('name')->nullable();                 // override / plain choice name
            $table->unsignedInteger('price')->nullable();      // null = ingredient price
            $table->integer('calories')->nullable();           // null = ingredient calories
            $table->boolean('is_default')->default(false);
            $table->unsignedSmallInteger('default_quantity')->default(0);
            $table->unsignedSmallInteger('min_quantity')->default(0);
            $table->unsignedSmallInteger('max_quantity')->default(1);
            $table->boolean('is_removable')->default(true);
            $table->boolean('is_reorderable')->default(true);
            $table->unsignedSmallInteger('layer_order')->default(0);  // stack position, 0 = bottom
            $table->unsignedSmallInteger('portions_per_unit')->default(1); // inventory usage
            $table->json('visual_override')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
            $table->index(['product_id', 'group_id', 'sort']);
        });

        Schema::create('product_option_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('type', 10); // excludes | requires
            $table->foreignId('option_id')->constrained('product_options')->cascadeOnDelete();
            $table->foreignId('target_option_id')->constrained('product_options')->cascadeOnDelete();
            $table->json('message')->nullable();
            $table->timestamps();
        });

        Schema::create('product_presets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->json('name');
            $table->json('description')->nullable();
            $table->json('configuration');
            $table->boolean('is_chef_pick')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('product_recommendations', function (Blueprint $table) {
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('recommended_product_id')->constrained('products')->cascadeOnDelete();
            $table->unsignedSmallInteger('sort')->default(0);
            $table->primary(['product_id', 'recommended_product_id']);
        });

        Schema::create('combo_slots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->json('name');
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('combo_slot_products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('combo_slot_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('extra_price')->default(0);
            $table->boolean('is_default')->default(false);
            $table->unique(['combo_slot_id', 'product_id']);
        });
    }

    public function down(): void
    {
        foreach (['combo_slot_products', 'combo_slots', 'product_recommendations', 'product_presets',
            'product_option_rules', 'product_options', 'product_option_groups', 'products',
            'allergen_ingredient', 'ingredients', 'allergens', 'categories'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
