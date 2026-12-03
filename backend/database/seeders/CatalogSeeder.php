<?php

namespace Database\Seeders;

use App\Models\Allergen;
use App\Models\Category;
use App\Models\ComboSlot;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionGroup;
use App\Models\ProductOptionRule;
use App\Models\ProductPreset;
use App\Models\Restaurant;
use Illuminate\Database\Seeder;

/**
 * STACK. demo catalog: realistic burgers, wraps, sides and drinks, each with a meaningful
 * builder definition. Prices are in cents (USD).
 */
class CatalogSeeder extends Seeder
{
    /** @var array<string, Ingredient> */
    private array $ing = [];

    private Restaurant $restaurant;

    public function run(Restaurant $restaurant): void
    {
        $this->restaurant = $restaurant;
        $this->allergens();
        $this->ingredients();
        $cats = $this->categories();
        $p = $this->products($cats);
        $this->combo($cats, $p);
        $this->recommendations($p);
    }

    private function allergens(): void
    {
        $list = [
            'gluten' => ['Gluten', 'الغلوتين'], 'milk' => ['Milk', 'الحليب'], 'egg' => ['Egg', 'البيض'],
            'soy' => ['Soy', 'الصويا'], 'sesame' => ['Sesame', 'السمسم'], 'mustard' => ['Mustard', 'الخردل'],
            'nuts' => ['Tree nuts', 'المكسرات'], 'peanuts' => ['Peanuts', 'الفول السوداني'], 'celery' => ['Celery', 'الكرفس'],
        ];
        foreach ($list as $code => [$en, $ar]) {
            Allergen::updateOrCreate(['code' => $code], ['name' => ['en' => $en, 'ar' => $ar]]);
        }
    }

    private function ingredients(): void
    {
        // slug => [en, ar, kind, price, kcal, P, C, F, allergens, visual, animation, dietary, stock]
        $data = [
            // Breads (split shapes render a base + a crown)
            'brioche-bun' => ['Brioche Bun', 'خبز بريوش', 'bread', 0, 210, 6, 36, 5, ['gluten', 'egg', 'milk'], ['shape' => 'bun', 'color' => '#E9A23B', 'accent' => '#B86B1C', 'height' => 22], 'drop', ['vegetarian']],
            'sesame-bun' => ['Toasted Sesame Bun', 'خبز بالسمسم', 'bread', 0, 200, 7, 35, 4, ['gluten', 'sesame'], ['shape' => 'bun', 'color' => '#E3A048', 'accent' => '#A86A26', 'height' => 22, 'pattern' => 'seeds'], 'drop', ['vegan', 'vegetarian']],
            'potato-bun' => ['Potato Bun', 'خبز البطاطا', 'bread', 0, 190, 5, 34, 3, ['gluten', 'milk'], ['shape' => 'bun', 'color' => '#EDB45C', 'accent' => '#C2843A', 'height' => 20], 'drop', ['vegetarian']],
            'sourdough' => ['Toasted Sourdough', 'خبز العجين المخمر', 'bread', 0, 180, 6, 34, 1, ['gluten'], ['shape' => 'bread', 'color' => '#DDB27C', 'accent' => '#9E6B37', 'height' => 16], 'drop', ['vegan', 'vegetarian']],
            'tortilla' => ['Flour Tortilla', 'خبز التورتيلا', 'bread', 0, 210, 6, 35, 5, ['gluten'], ['shape' => 'tortilla', 'color' => '#EED9A8', 'accent' => '#C9A66B', 'height' => 6], 'slide', ['vegan', 'vegetarian']],
            // Proteins
            'beef-patty' => ['Aged Beef Patty', 'قطعة لحم بقري معتّق', 'protein', 350, 290, 22, 0, 21, [], ['shape' => 'patty', 'color' => '#6B3A24', 'accent' => '#3F2114', 'height' => 18, 'width' => 96], 'drop', ['halal'], 120],
            'grilled-chicken' => ['Grilled Chicken Breast', 'صدر دجاج مشوي', 'protein', 300, 220, 31, 1, 9, [], ['shape' => 'chicken_fillet', 'color' => '#D9A066', 'accent' => '#A86F38', 'height' => 16, 'width' => 92], 'drop', ['halal'], 120],
            'crispy-chicken' => ['Crispy Buttermilk Chicken', 'دجاج مقرمش باللبن', 'protein', 350, 340, 26, 18, 18, ['gluten', 'egg', 'milk'], ['shape' => 'crispy_chicken', 'color' => '#D88A2F', 'accent' => '#9C5A14', 'height' => 20, 'width' => 100], 'bounce', ['halal'], 100],
            'plant-patty' => ['Smoky Plant Patty', 'قطعة نباتية مدخنة', 'protein', 350, 260, 19, 9, 17, ['soy', 'gluten'], ['shape' => 'patty', 'color' => '#7A4E2D', 'accent' => '#4F301A', 'height' => 18, 'width' => 94], 'drop', ['vegan', 'vegetarian'], 60],
            // Cheese
            'cheddar' => ['Aged Cheddar', 'جبنة شيدر معتقة', 'cheese', 100, 80, 5, 0, 7, ['milk'], ['shape' => 'cheese_slice', 'color' => '#F5B83D', 'accent' => '#DA9418', 'height' => 4, 'overlap' => 2], 'drop', ['vegetarian'], 200],
            'swiss' => ['Swiss Emmental', 'جبنة سويسرية', 'cheese', 150, 90, 7, 0, 7, ['milk'], ['shape' => 'cheese_slice', 'color' => '#F4E3A1', 'accent' => '#D9C27A', 'height' => 4, 'overlap' => 2], 'drop', ['vegetarian'], 120],
            'vegan-cheese' => ['Vegan Cheese', 'جبنة نباتية', 'cheese', 125, 70, 1, 4, 6, ['soy'], ['shape' => 'cheese_slice', 'color' => '#F2D27A', 'accent' => '#D3AF4E', 'height' => 4, 'overlap' => 2], 'drop', ['vegan', 'vegetarian'], 80],
            // Vegetables
            'lettuce' => ['Crisp Lettuce', 'خس مقرمش', 'vegetable', 30, 5, 0, 1, 0, [], ['shape' => 'lettuce', 'color' => '#7CB342', 'accent' => '#4E7D23', 'height' => 7, 'width' => 104], 'float', ['vegan', 'vegetarian']],
            'tomato' => ['Vine Tomato', 'طماطم طازجة', 'vegetable', 50, 5, 0, 1, 0, [], ['shape' => 'tomato', 'color' => '#E53935', 'accent' => '#A61B1B', 'height' => 6, 'width' => 90], 'pop', ['vegan', 'vegetarian']],
            'red-onion' => ['Red Onion Rings', 'حلقات بصل أحمر', 'vegetable', 30, 10, 0, 2, 0, [], ['shape' => 'onion', 'color' => '#F3E5F5', 'accent' => '#AB47BC', 'height' => 4, 'width' => 86], 'rotate', ['vegan', 'vegetarian']],
            'caramelized-onion' => ['Caramelized Onions', 'بصل مكرمل', 'vegetable', 75, 40, 0, 7, 1, [], ['shape' => 'sauce', 'color' => '#A0612B', 'accent' => '#6E3C14', 'height' => 5, 'width' => 88], 'spring', ['vegan', 'vegetarian']],
            'pickles' => ['Dill Pickles', 'مخلل الخيار', 'vegetable', 30, 5, 0, 1, 0, [], ['shape' => 'pickles', 'color' => '#8BC34A', 'accent' => '#4F7A1F', 'height' => 4, 'width' => 84], 'pop', ['vegan', 'vegetarian']],
            'jalapeno' => ['Fresh Jalapeños', 'هالبينو طازج', 'vegetable', 50, 5, 0, 1, 0, [], ['shape' => 'jalapeno', 'color' => '#43A047', 'accent' => '#1B5E20', 'height' => 4, 'width' => 82], 'shake', ['vegan', 'vegetarian', 'spicy']],
            'avocado' => ['Smashed Avocado', 'أفوكادو مهروس', 'vegetable', 150, 80, 1, 4, 7, [], ['shape' => 'avocado', 'color' => '#9CCC65', 'accent' => '#5B8C2A', 'height' => 8, 'width' => 88], 'spring', ['vegan', 'vegetarian'], 40],
            'mushroom' => ['Roasted Mushrooms', 'فطر محمص', 'vegetable', 100, 25, 2, 3, 1, [], ['shape' => 'mushroom', 'color' => '#8D6E63', 'accent' => '#4E342E', 'height' => 6, 'width' => 88], 'drop', ['vegan', 'vegetarian']],
            // Extras
            'bacon' => ['Smoked Beef Bacon', 'بيكون بقري مدخن', 'extra', 200, 90, 6, 0, 7, [], ['shape' => 'bacon', 'color' => '#B5452B', 'accent' => '#6E2412', 'height' => 5, 'width' => 98], 'slide', ['halal'], 150],
            'fried-egg' => ['Free-range Fried Egg', 'بيضة مقلية', 'extra', 125, 90, 6, 0, 7, ['egg'], ['shape' => 'egg', 'color' => '#FFFDF7', 'accent' => '#FBC02D', 'height' => 6, 'width' => 94], 'flip', ['vegetarian']],
            // Sauces
            'house-sauce' => ['STACK House Sauce', 'صلصة ستاك الخاصة', 'sauce', 50, 60, 0, 2, 6, ['egg', 'mustard'], ['shape' => 'sauce', 'color' => '#F4A259', 'accent' => '#D9822B', 'height' => 3, 'width' => 82], 'fade', ['vegetarian']],
            'bbq-sauce' => ['Smoky BBQ Sauce', 'صلصة باربكيو مدخنة', 'sauce', 50, 45, 0, 11, 0, ['mustard'], ['shape' => 'sauce', 'color' => '#6D2E1A', 'accent' => '#451A0D', 'height' => 3, 'width' => 82], 'fade', ['vegan', 'vegetarian']],
            'garlic-sauce' => ['Whipped Garlic Sauce', 'صلصة الثوم', 'sauce', 50, 70, 0, 1, 8, [], ['shape' => 'sauce', 'color' => '#FFF6E5', 'accent' => '#E8D9BE', 'height' => 3, 'width' => 82], 'fade', ['vegan', 'vegetarian']],
            'spicy-mayo' => ['Chipotle Spicy Mayo', 'مايونيز حار بالشيبوتلي', 'sauce', 50, 80, 0, 1, 9, ['egg'], ['shape' => 'sauce', 'color' => '#FF7043', 'accent' => '#D84315', 'height' => 3, 'width' => 82], 'shake', ['vegetarian', 'spicy']],
            'truffle-sauce' => ['Black Truffle Aioli', 'أيولي الكمأة السوداء', 'sauce', 150, 90, 0, 1, 10, ['egg', 'milk'], ['shape' => 'sauce', 'color' => '#5D4A3A', 'accent' => '#3A2C20', 'height' => 3, 'width' => 82], 'fade', ['vegetarian']],
            'ketchup' => ['Tomato Ketchup', 'كاتشب', 'sauce', 0, 20, 0, 5, 0, [], ['shape' => 'sauce', 'color' => '#D32F2F', 'accent' => '#9A1B1B', 'height' => 3, 'width' => 80], 'fade', ['vegan', 'vegetarian']],
            // Sides
            'fries' => ['Skin-on Fries', 'بطاطا مقلية بالقشر', 'side', 0, 320, 4, 41, 15, [], ['shape' => 'fries', 'color' => '#F9C74F', 'accent' => '#D99A1E', 'height' => 30], 'drop', ['vegan', 'vegetarian']],
            'cheese-sauce' => ['Molten Cheese Sauce', 'صلصة الجبن الذائبة', 'sauce', 100, 120, 4, 5, 9, ['milk'], ['shape' => 'sauce', 'color' => '#FFC107', 'accent' => '#E0A000', 'height' => 4], 'fade', ['vegetarian']],
            'bacon-bits' => ['Crispy Bacon Bits', 'قطع بيكون مقرمشة', 'topping', 150, 70, 5, 0, 5, [], ['shape' => 'topping_scatter', 'color' => '#A63A22', 'accent' => '#6E2412'], 'pop', ['halal'], 100],
            'spring-onion' => ['Spring Onion', 'بصل أخضر', 'topping', 0, 2, 0, 0, 0, [], ['shape' => 'topping_scatter', 'color' => '#66BB6A', 'accent' => '#2E7D32'], 'pop', ['vegan', 'vegetarian']],
            // Drinks
            'vanilla-base' => ['Madagascar Vanilla', 'فانيليا مدغشقر', 'drink', 0, 380, 9, 52, 15, ['milk'], ['shape' => 'liquid', 'color' => '#FFF1D0', 'accent' => '#EAD6A6'], 'fade', ['vegetarian']],
            'chocolate-base' => ['Belgian Chocolate', 'شوكولاتة بلجيكية', 'drink', 0, 420, 10, 58, 17, ['milk', 'soy'], ['shape' => 'liquid', 'color' => '#5D3A1A', 'accent' => '#3B2410'], 'fade', ['vegetarian']],
            'strawberry-base' => ['Strawberry', 'فراولة', 'drink', 0, 390, 9, 56, 14, ['milk'], ['shape' => 'liquid', 'color' => '#F48FB1', 'accent' => '#D86A92'], 'fade', ['vegetarian']],
            'whipped-cream' => ['Whipped Cream', 'كريمة مخفوقة', 'topping', 75, 80, 1, 3, 7, ['milk'], ['shape' => 'cream', 'color' => '#FFFFFF', 'accent' => '#F1E9DF', 'height' => 18], 'bounce', ['vegetarian']],
            'caramel-drizzle' => ['Salted Caramel Drizzle', 'صلصة كراميل مملحة', 'topping', 50, 60, 0, 12, 2, ['milk'], ['shape' => 'sauce', 'color' => '#C68E17', 'accent' => '#8F620B', 'height' => 3], 'fade', ['vegetarian']],
            'cookie-crumble' => ['Cookie Crumble', 'فتات البسكويت', 'topping', 100, 90, 1, 13, 4, ['gluten', 'soy'], ['shape' => 'topping_scatter', 'color' => '#3E2723', 'accent' => '#1B1210'], 'pop', ['vegetarian']],
            'cola' => ['Cola', 'كولا', 'drink', 0, 140, 0, 39, 0, [], ['shape' => 'liquid', 'color' => '#3E1F0D', 'accent' => '#2A1408'], 'fade', ['vegan', 'vegetarian']],
            'lemon-soda' => ['Sparkling Lemonade', 'ليموناضة فوّارة', 'drink', 0, 110, 0, 28, 0, [], ['shape' => 'liquid', 'color' => '#F0F4A8', 'accent' => '#D7DD70'], 'fade', ['vegan', 'vegetarian']],
            'orange-soda' => ['Blood Orange Soda', 'صودا البرتقال الأحمر', 'drink', 0, 120, 0, 31, 0, [], ['shape' => 'liquid', 'color' => '#FF8A50', 'accent' => '#E2602A'], 'fade', ['vegan', 'vegetarian']],
            'ice' => ['Ice', 'ثلج', 'topping', 0, 0, 0, 0, 0, [], ['shape' => 'ice', 'color' => '#E3F2FD', 'accent' => '#BBDEFB', 'height' => 10], 'drop', ['vegan', 'vegetarian']],
            'lemon-slice' => ['Lemon Slice', 'شريحة ليمون', 'topping', 0, 2, 0, 1, 0, [], ['shape' => 'topping_scatter', 'color' => '#FFF176', 'accent' => '#FBC02D'], 'pop', ['vegan', 'vegetarian']],
        ];

        $allergens = Allergen::pluck('id', 'code');
        foreach ($data as $slug => $row) {
            [$en, $ar, $kind, $price, $kcal, $p, $c, $f, $alg, $visual, $anim, $diet] = $row;
            $stock = $row[12] ?? null;
            $ingredient = Ingredient::firstOrNew(['restaurant_id' => $this->restaurant->id, 'slug' => $slug]);
            $ingredient->fill([
                'name' => ['en' => $en, 'ar' => $ar], 'kind' => $kind, 'price' => $price, 'calories' => $kcal,
                'protein_g' => $p, 'carbs_g' => $c, 'fat_g' => $f, 'visual' => $visual,
                'animation' => ['preset' => $anim, 'duration' => 0.55, 'intensity' => 1], 'dietary' => $diet,
                'is_available' => true, 'track_stock' => $stock !== null, 'low_stock_threshold' => $stock ? (int) round($stock * 0.15) : 10,
            ]);
            $ingredient->stock_quantity = $stock ?? 0;
            $ingredient->save();
            $ingredient->allergens()->sync(array_map(fn ($a) => $allergens[$a], $alg));
            $this->ing[$slug] = $ingredient;
        }
    }

    private function categories(): array
    {
        $rows = [
            'burgers' => ['Burgers', 'برغر', 'Stacked to order on toasted buns.', 'تُبنى حسب طلبك على خبز محمص.', 'burger'],
            'wraps' => ['Wraps & Sandwiches', 'لفائف وسندويشات', 'Rolled, pressed and packed with flavour.', 'ملفوفة ومحمصة ومليئة بالنكهة.', 'wrap'],
            'meals' => ['Meals', 'الوجبات', 'Burger, side and drink — for less.', 'برغر وطبق جانبي ومشروب بسعر أقل.', 'meal'],
            'sides' => ['Sides', 'أطباق جانبية', 'Crispy, loaded, shareable.', 'مقرمشة وغنية وللمشاركة.', 'fries'],
            'drinks' => ['Shakes & Drinks', 'مشروبات وميلك شيك', 'Hand-spun shakes and crafted sodas.', 'ميلك شيك مخفوق يدويًا ومشروبات غازية.', 'drink'],
        ];
        $out = [];
        $i = 0;
        foreach ($rows as $slug => [$en, $ar, $den, $dar, $icon]) {
            $out[$slug] = Category::updateOrCreate(
                ['restaurant_id' => $this->restaurant->id, 'slug' => $slug],
                ['name' => ['en' => $en, 'ar' => $ar], 'description' => ['en' => $den, 'ar' => $dar], 'icon' => $icon, 'sort' => $i++, 'is_active' => true]
            );
        }

        return $out;
    }

    /** @return array<string, Product> */
    private function products(array $cats): array
    {
        $p = [];

        // Shared burger builder pieces: [slug, default?, defaultQty, maxQty, layer, removable, reorderable, priceOverride]
        $buns = fn (string $default = 'brioche-bun') => ['Bun', 'الخبز', 'base', 'single', 1, null, [
            ['brioche-bun', $default === 'brioche-bun', 1, 1, 0, true, false],
            ['sesame-bun', $default === 'sesame-bun', 1, 1, 0, true, false],
            ['potato-bun', $default === 'potato-bun', 1, 1, 0, true, false],
        ]];
        $cheese = fn (array $defaults = []) => ['Cheese', 'الجبن', 'cheese', 'multiple', 0, 2, [
            ['cheddar', in_array('cheddar', $defaults, true), in_array('cheddar', $defaults, true) ? 1 : 0, 3, 30],
            ['swiss', in_array('swiss', $defaults, true), in_array('swiss', $defaults, true) ? 1 : 0, 2, 31],
            ['vegan-cheese', false, 0, 2, 32],
        ]];
        $toppings = fn (array $defaults) => ['Toppings', 'الإضافات', 'toppings', 'multiple', 0, 6, array_map(
            fn ($t) => [$t[0], in_array($t[0], $defaults, true), in_array($t[0], $defaults, true) ? 1 : 0, $t[1], $t[2]],
            [['caramelized-onion', 2, 40], ['mushroom', 2, 41], ['red-onion', 2, 44], ['pickles', 2, 46], ['jalapeno', 2, 48], ['tomato', 2, 50], ['avocado', 2, 52], ['lettuce', 2, 55]]
        )];
        $sauces = fn (array $defaults) => ['Sauces', 'الصلصات', 'sauce', 'multiple', 0, 3, array_map(
            fn ($s) => [$s, in_array($s, $defaults, true), in_array($s, $defaults, true) ? 1 : 0, 2, 60],
            ['house-sauce', 'bbq-sauce', 'garlic-sauce', 'spicy-mayo', 'truffle-sauce', 'ketchup']
        )];
        $extras = fn (array $defaults = []) => ['Extras', 'إضافات مميزة', 'extras', 'multiple', 0, null, [
            ['bacon', in_array('bacon', $defaults, true), in_array('bacon', $defaults, true) ? 1 : 0, 3, 35],
            ['fried-egg', false, 0, 2, 37],
        ]];

        $p['classic-chicken'] = $this->product($cats['burgers'], 'classic-chicken', 'burger', 850,
            ['Classic Chicken', 'الدجاج الكلاسيكي'],
            ['Chargrilled chicken breast, aged cheddar, crisp lettuce, vine tomato and our house sauce on a buttery brioche bun.', 'صدر دجاج مشوي مع شيدر معتّق وخس مقرمش وطماطم وصلصة ستاك الخاصة على خبز بريوش.'],
            ['Our bestseller — juicy, simple, endlessly tweakable.', 'الأكثر طلبًا — بسيط ومليء بالعصارة وقابل للتخصيص.'],
            ['is_featured' => true, 'is_popular' => true, 'dietary' => ['halal'], 'prep_time_minutes' => 9],
            [$buns(), ['Protein', 'البروتين', 'protein', 'multiple', 1, 2, [
                ['grilled-chicken', true, 1, 3, 20, true, true, 300], ['crispy-chicken', false, 0, 2, 21, true, true, 350], ['beef-patty', false, 0, 2, 22, true, true, 350],
            ]], $cheese(['cheddar']), $toppings(['lettuce', 'tomato']), $sauces(['house-sauce']), $extras()],
            presets: [['Chef\'s Double Stack', 'دبل ستاك الشيف', 'Double chicken, double cheddar, jalapeños and chipotle mayo.', ['grilled-chicken' => 2, 'cheddar' => 2, 'jalapeno' => 1, 'spicy-mayo' => 1, 'house-sauce' => 1, 'lettuce' => 1, 'tomato' => 1, 'brioche-bun' => 1]]],
            rules: [['excludes', 'vegan-cheese', 'cheddar'], ['excludes', 'vegan-cheese', 'swiss']],
        );

        $p['smoky-bbq-beef'] = $this->product($cats['burgers'], 'smoky-bbq-beef', 'burger', 1050,
            ['Smoky BBQ Beef', 'البقري المدخن بالباربكيو'],
            ['Aged beef patty, smoked beef bacon, cheddar, caramelized onions and smoky BBQ sauce on a toasted sesame bun.', 'قطعة لحم بقري معتّق مع بيكون بقري مدخن وشيدر وبصل مكرمل وصلصة باربكيو مدخنة على خبز بالسمسم.'],
            ['Low-and-slow flavour in every bite.', 'نكهة مدخنة في كل قضمة.'],
            ['is_popular' => true, 'dietary' => ['halal'], 'prep_time_minutes' => 11],
            [$buns('sesame-bun'), ['Patty', 'اللحم', 'protein', 'multiple', 1, 2, [
                ['beef-patty', true, 1, 3, 20, false, true, 350], ['plant-patty', false, 0, 2, 21, true, true, 350],
            ]], ['How it\'s cooked', 'درجة الطهي', 'preparation', 'single', 1, null, [
                ['@medium:Medium:متوسط', true, 1, 1, 0], ['@well:Well done:مستوي جيدًا', false, 0, 1, 0],
            ]], $cheese(['cheddar']), $toppings(['caramelized-onion', 'pickles']), $sauces(['bbq-sauce']), $extras(['bacon'])],
            presets: [['The Pitmaster', 'سيد الشواء', 'Double beef, triple bacon, extra BBQ — not for the faint-hearted.', ['beef-patty' => 2, 'bacon' => 3, 'bbq-sauce' => 2, 'cheddar' => 1, 'caramelized-onion' => 1, 'pickles' => 1, 'sesame-bun' => 1, '@medium' => 1]]],
        );

        $p['spicy-crispy-chicken'] = $this->product($cats['burgers'], 'spicy-crispy-chicken', 'burger', 950,
            ['Spicy Crispy Chicken', 'الدجاج المقرمش الحار'],
            ['Buttermilk fried chicken, fresh jalapeños, pickles, crisp lettuce and chipotle spicy mayo on a potato bun.', 'دجاج مقلي باللبن مع هالبينو طازج ومخلل وخس وصلصة مايونيز حارة على خبز البطاطا.'],
            ['Crunch first, heat second.', 'قرمشة أولًا ثم حرارة.'],
            ['is_new' => true, 'dietary' => ['halal', 'spicy'], 'prep_time_minutes' => 10],
            [$buns('potato-bun'), ['Protein', 'البروتين', 'protein', 'multiple', 1, 2, [
                ['crispy-chicken', true, 1, 3, 20, true, true, 350], ['grilled-chicken', false, 0, 2, 21, true, true, 300],
            ]], $cheese([]), $toppings(['jalapeno', 'pickles', 'lettuce']), $sauces(['spicy-mayo']), $extras()],
            rules: [['requires', 'jalapeno', 'spicy-mayo', ['en' => 'Jalapeños come with our chipotle spicy mayo — add it back to keep them.', 'ar' => 'يأتي الهالبينو مع المايونيز الحار — أعد إضافته للاحتفاظ به.']]],
        );

        $p['double-cheese-burger'] = $this->product($cats['burgers'], 'double-cheese-burger', 'burger', 1150,
            ['Double Cheese Burger', 'برغر الجبن المزدوج'],
            ['Two aged beef patties, two slices of cheddar, pickles, red onion and house sauce. Stacked tall.', 'قطعتا لحم بقري معتّق مع شريحتي شيدر ومخلل وبصل أحمر وصلصة ستاك. مكدّس عاليًا.'],
            ['The tall one.', 'البرغر الطويل.'],
            ['is_featured' => true, 'is_popular' => true, 'dietary' => ['halal'], 'prep_time_minutes' => 11],
            [$buns(), ['Patties', 'اللحم', 'protein', 'multiple', 1, 1, [
                ['beef-patty', true, 2, 4, 20, false, true, 350],
            ]], $cheese(['cheddar']), $toppings(['pickles', 'red-onion']), $sauces(['house-sauce', 'ketchup']), $extras()],
            defaultsOverride: ['cheddar' => 2],
            rules: [['excludes', 'vegan-cheese', 'cheddar'], ['excludes', 'vegan-cheese', 'swiss']],
        );

        $p['truffle-mushroom'] = $this->product($cats['burgers'], 'truffle-mushroom', 'burger', 1250,
            ['Truffle Mushroom Burger', 'برغر الفطر والكمأة'],
            ['Aged beef, roasted mushrooms, Swiss Emmental and black truffle aioli on a brioche bun.', 'لحم بقري معتّق مع فطر محمص وجبنة سويسرية وأيولي الكمأة السوداء على خبز بريوش.'],
            ['Earthy, rich and a little bit fancy.', 'غني بنكهة ترابية وفاخر قليلًا.'],
            ['dietary' => ['halal'], 'prep_time_minutes' => 12],
            [$buns(), ['Patty', 'اللحم', 'protein', 'multiple', 1, 2, [
                ['beef-patty', true, 1, 3, 20, false, true, 350], ['grilled-chicken', false, 0, 2, 21, true, true, 300],
            ]], $cheese(['swiss']), $toppings(['mushroom', 'lettuce']), $sauces(['truffle-sauce']), $extras()],
        );

        $p['veggie-burger'] = $this->product($cats['burgers'], 'veggie-burger', 'burger', 950,
            ['Veggie Burger', 'البرغر النباتي'],
            ['Smoky plant patty, smashed avocado, vegan cheese, tomato, lettuce and garlic sauce on a sesame bun. 100% plant-based as built.', 'قطعة نباتية مدخنة مع أفوكادو ووجبنة نباتية وطماطم وخس وصلصة الثوم على خبز بالسمسم. نباتي بالكامل.'],
            ['Plant-based, zero compromise.', 'نباتي بدون تنازلات.'],
            ['dietary' => ['vegan', 'vegetarian'], 'prep_time_minutes' => 9],
            [$buns('sesame-bun'), ['Protein', 'البروتين', 'protein', 'multiple', 1, 2, [
                ['plant-patty', true, 1, 3, 20, false, true, 350],
            ]], $cheese([]), $toppings(['avocado', 'tomato', 'lettuce']), $sauces(['garlic-sauce']), $extras()],
            defaultsOverride: ['vegan-cheese' => 1],
            rules: [['excludes', 'vegan-cheese', 'cheddar'], ['excludes', 'vegan-cheese', 'swiss']],
        );

        $p['grilled-chicken-wrap'] = $this->product($cats['wraps'], 'grilled-chicken-wrap', 'wrap', 900,
            ['Grilled Chicken Wrap', 'لفافة الدجاج المشوي'],
            ['Grilled chicken, crisp lettuce, tomato, red onion and whipped garlic sauce rolled in a warm flour tortilla.', 'دجاج مشوي مع خس وطماطم وبصل أحمر وصلصة الثوم ملفوفة في خبز تورتيلا دافئ.'],
            ['Wrapped tight, packed full.', 'ملفوفة بإحكام ومليئة.'],
            ['dietary' => ['halal'], 'prep_time_minutes' => 7],
            [['Wrap', 'الخبز', 'base', 'single', 1, null, [['tortilla', true, 1, 1, 0, false, false]]],
                ['Protein', 'البروتين', 'protein', 'multiple', 1, 2, [['grilled-chicken', true, 1, 3, 20, true, true, 300], ['crispy-chicken', false, 0, 2, 21, true, true, 350]]],
                $cheese([]), $toppings(['lettuce', 'tomato', 'red-onion']), $sauces(['garlic-sauce'])],
        );

        $p['loaded-fries'] = $this->product($cats['sides'], 'loaded-fries', 'side', 650,
            ['Loaded Fries', 'بطاطا محمّلة'],
            ['Skin-on fries smothered in molten cheese sauce, topped with crispy bacon bits and spring onion.', 'بطاطا بالقشر مغطاة بصلصة الجبن الذائبة مع قطع البيكون المقرمشة والبصل الأخضر.'],
            ['Share them. Or don\'t.', 'شاركها… أو لا.'],
            ['is_popular' => true, 'dietary' => ['halal'], 'prep_time_minutes' => 6],
            [['Base', 'القاعدة', 'base', 'single', 1, null, [['fries', true, 1, 1, 0, false, false]]],
                ['Toppings', 'الإضافات', 'toppings', 'multiple', 0, null, [
                    ['cheese-sauce', true, 1, 2, 10], ['bacon-bits', true, 1, 2, 20], ['jalapeno', false, 0, 2, 25], ['spring-onion', true, 1, 1, 30],
                ]],
                ['Dip', 'الصلصة', 'sauce', 'multiple', 0, 2, [['spicy-mayo', false, 0, 2, 40], ['garlic-sauce', false, 0, 2, 40], ['ketchup', false, 0, 2, 40]]]],
            rules: [['requires', 'bacon-bits', 'cheese-sauce', ['en' => 'Bacon bits are served on cheese sauce.', 'ar' => 'تُقدَّم قطع البيكون على صلصة الجبن.']]],
        );

        $p['classic-fries'] = $this->product($cats['sides'], 'classic-fries', 'side', 350,
            ['Classic Fries', 'بطاطا كلاسيكية'],
            ['Skin-on fries, sea salt. Crispy outside, fluffy inside.', 'بطاطا بالقشر مع ملح البحر. مقرمشة من الخارج وطرية من الداخل.'],
            ['The perfect sidekick.', 'الرفيق المثالي.'],
            ['dietary' => ['vegan', 'vegetarian'], 'prep_time_minutes' => 5],
            [['Base', 'القاعدة', 'base', 'single', 1, null, [['fries', true, 1, 1, 0, false, false]]],
                ['Dip', 'الصلصة', 'sauce', 'multiple', 0, 2, [['ketchup', true, 1, 2, 40], ['garlic-sauce', false, 0, 2, 40], ['spicy-mayo', false, 0, 2, 40]]]],
        );

        $p['milkshake'] = $this->product($cats['drinks'], 'milkshake', 'drink', 550,
            ['Hand-spun Milkshake', 'ميلك شيك مخفوق يدويًا'],
            ['Thick, hand-spun shake made with real ice cream. Pick a flavour, then pile on the toppings.', 'ميلك شيك كثيف مصنوع من آيس كريم حقيقي. اختر النكهة ثم أضف ما تحب.'],
            ['Thick enough to hold a spoon up.', 'كثيف لدرجة أن الملعقة تقف فيه.'],
            ['dietary' => ['vegetarian'], 'prep_time_minutes' => 4],
            [['Size', 'الحجم', 'size', 'single', 1, null, [['@regular:Regular (350ml):عادي', true, 1, 1, 0, true, true, 0], ['@large:Large (500ml):كبير', false, 0, 1, 0, true, true, 150]]],
                ['Flavour', 'النكهة', 'drink', 'single', 1, null, [['vanilla-base', true, 1, 1, 0, true, false], ['chocolate-base', false, 0, 1, 0, true, false], ['strawberry-base', false, 0, 1, 0, true, false]]],
                ['Sweetness', 'التحلية', 'preparation', 'single', 1, null, [['@sweet-regular:Regular:عادي', true, 1, 1, 0], ['@sweet-less:Less sweet:أقل حلاوة', false, 0, 1, 0]]],
                ['Toppings', 'الإضافات', 'toppings', 'multiple', 0, 3, [['whipped-cream', true, 1, 2, 30], ['caramel-drizzle', false, 0, 2, 35], ['cookie-crumble', false, 0, 2, 40]]],
                ['Extras', 'إضافات', 'extras', 'multiple', 0, null, [['@extra-scoop:Extra scoop:مغرفة إضافية', false, 0, 2, 0, true, true, 150]]]],
        );

        $p['soft-drink'] = $this->product($cats['drinks'], 'soft-drink', 'drink', 250,
            ['Craft Soda', 'مشروب غازي'],
            ['Ice-cold soda, poured to order.', 'مشروب غازي بارد يُسكب عند الطلب.'],
            ['Cold, fizzy, done.', 'بارد وفوّار.'],
            ['dietary' => ['vegan', 'vegetarian'], 'prep_time_minutes' => 1],
            [['Size', 'الحجم', 'size', 'single', 1, null, [['@regular:Regular:عادي', true, 1, 1, 0, true, true, 0], ['@large:Large:كبير', false, 0, 1, 0, true, true, 80]]],
                ['Flavour', 'النكهة', 'drink', 'single', 1, null, [['cola', true, 1, 1, 0, true, false], ['lemon-soda', false, 0, 1, 0, true, false], ['orange-soda', false, 0, 1, 0, true, false]]],
                ['Ice', 'الثلج', 'toppings', 'multiple', 0, null, [['ice', true, 1, 2, 10], ['lemon-slice', false, 0, 1, 20]]]],
        );

        return $p;
    }

    /**
     * @param  list<array>  $groups  [nameEn, nameAr, step, selection, min, max, options]
     *         option: [slug|@key:En:Ar, isDefault, defaultQty, maxQty, layerOrder, removable?, reorderable?, price?]
     */
    private function product(Category $cat, string $slug, string $template, int $price, array $name, array $desc, array $short, array $attrs, array $groups,
        array $presets = [], array $rules = [], array $defaultsOverride = []): Product
    {
        $product = Product::withTrashed()->firstOrNew(['restaurant_id' => $this->restaurant->id, 'slug' => $slug]);
        $product->fill(array_merge([
            'category_id' => $cat->id, 'name' => ['en' => $name[0], 'ar' => $name[1]],
            'description' => ['en' => $desc[0], 'ar' => $desc[1]], 'short_description' => ['en' => $short[0], 'ar' => $short[1]],
            'type' => 'item', 'builder_template' => $template, 'base_price' => $price, 'base_calories' => 0,
            'image_path' => null, 'is_customizable' => true, 'is_active' => true, 'sort' => Product::where('category_id', $cat->id)->count(),
            'seo' => ['title' => $name[0].' — build it your way', 'description' => $short[0].' '.mb_substr($desc[0], 0, 110)],
        ], $attrs));
        $product->deleted_at = null;
        $product->save();
        $product->optionGroups()->delete();
        $product->rules()->delete();
        $product->presets()->delete();

        $keys = [];
        foreach ($groups as $gi => [$gEn, $gAr, $step, $selection, $min, $max, $options]) {
            $group = ProductOptionGroup::create([
                'product_id' => $product->id, 'name' => ['en' => $gEn, 'ar' => $gAr], 'step' => $step,
                'selection' => $selection, 'min_select' => $min, 'max_select' => $selection === 'single' ? 1 : $max, 'sort' => $gi,
                'free_selections' => $step === 'sauce' && $selection === 'multiple' ? 1 : 0,
            ]);
            foreach ($options as $oi => $o) {
                [$ref, $isDefault, $defQty, $maxQty, $layer] = $o;
                $removable = $o[5] ?? true;
                $reorderable = $o[6] ?? true;
                $optPrice = $o[7] ?? null;
                $ingredientId = null;
                $optName = null;
                if (str_starts_with($ref, '@')) {
                    [$key, $en, $ar] = explode(':', substr($ref, 1));
                    $optName = ['en' => $en, 'ar' => $ar];
                    $ref = '@'.$key;
                } else {
                    $ingredientId = $this->ing[$ref]->id;
                }
                if (isset($defaultsOverride[$ref])) {
                    $isDefault = $defaultsOverride[$ref] > 0;
                    $defQty = $defaultsOverride[$ref];
                }
                $option = ProductOption::create([
                    'product_id' => $product->id, 'group_id' => $group->id, 'ingredient_id' => $ingredientId, 'name' => $optName,
                    'price' => $optPrice, 'is_default' => $isDefault, 'default_quantity' => $isDefault ? max(1, $defQty) : 0,
                    'min_quantity' => 0, 'max_quantity' => $maxQty, 'is_removable' => $removable, 'is_reorderable' => $reorderable,
                    'layer_order' => $layer, 'portions_per_unit' => 1, 'is_active' => true, 'sort' => $oi,
                ]);
                $keys[$ref] = $option->id;
            }
        }

        foreach ($rules as $rule) {
            ProductOptionRule::create([
                'product_id' => $product->id, 'type' => $rule[0], 'option_id' => $keys[$rule[1]], 'target_option_id' => $keys[$rule[2]], 'message' => $rule[3] ?? null,
            ]);
        }

        foreach ($presets as $i => [$en, $ar, $descEn, $config]) {
            ProductPreset::create([
                'product_id' => $product->id, 'name' => ['en' => $en, 'ar' => $ar], 'description' => ['en' => $descEn, 'ar' => $descEn],
                'is_chef_pick' => true, 'sort' => $i,
                'configuration' => ['options' => array_map(fn ($k, $q) => ['id' => $keys[$k], 'qty' => $q], array_keys($config), $config)],
            ]);
        }

        return $product;
    }

    private function combo(array $cats, array $p): void
    {
        $combo = Product::withTrashed()->firstOrNew(['restaurant_id' => $this->restaurant->id, 'slug' => 'stack-meal']);
        $combo->fill([
            'category_id' => $cats['meals']->id, 'name' => ['en' => 'The STACK Meal', 'ar' => 'وجبة ستاك'],
            'description' => ['en' => 'Any signature burger, a side and a drink. Customise every part — the burger builder works inside the meal too.', 'ar' => 'أي برغر مميز مع طبق جانبي ومشروب. خصّص كل جزء — منشئ البرغر يعمل داخل الوجبة أيضًا.'],
            'short_description' => ['en' => 'Burger + side + drink, built your way.', 'ar' => 'برغر + طبق جانبي + مشروب، كما تحب.'],
            'type' => 'combo', 'builder_template' => 'burger', 'base_price' => 1290, 'compare_at_price' => 850 + 350 + 250,
            'is_customizable' => true, 'is_active' => true, 'is_featured' => true, 'dietary' => ['halal'], 'prep_time_minutes' => 12,
            'seo' => ['title' => 'The STACK Meal — burger, side & drink', 'description' => 'Pick any signature burger, a side and a drink and customise each one. Save versus ordering separately.'],
        ]);
        $combo->deleted_at = null;
        $combo->save();
        $combo->comboSlots()->delete();

        $slots = [
            [['Burger', 'البرغر'], ['classic-chicken' => [0, true], 'spicy-crispy-chicken' => [50, false], 'smoky-bbq-beef' => [150, false], 'double-cheese-burger' => [250, false], 'veggie-burger' => [50, false]]],
            [['Side', 'الطبق الجانبي'], ['classic-fries' => [0, true], 'loaded-fries' => [200, false]]],
            [['Drink', 'المشروب'], ['soft-drink' => [0, true], 'milkshake' => [250, false]]],
        ];
        foreach ($slots as $i => [$name, $choices]) {
            $slot = ComboSlot::create(['product_id' => $combo->id, 'name' => ['en' => $name[0], 'ar' => $name[1]], 'sort' => $i]);
            foreach ($choices as $slug => [$extra, $default]) {
                $slot->choices()->create(['product_id' => $p[$slug]->id, 'extra_price' => $extra, 'is_default' => $default]);
            }
        }
    }

    private function recommendations(array $p): void
    {
        $map = [
            'classic-chicken' => ['loaded-fries', 'milkshake', 'soft-drink'],
            'smoky-bbq-beef' => ['loaded-fries', 'soft-drink', 'milkshake'],
            'spicy-crispy-chicken' => ['classic-fries', 'milkshake'],
            'double-cheese-burger' => ['loaded-fries', 'soft-drink'],
            'truffle-mushroom' => ['classic-fries', 'soft-drink'],
            'veggie-burger' => ['classic-fries', 'soft-drink'],
            'grilled-chicken-wrap' => ['classic-fries', 'soft-drink'],
            'loaded-fries' => ['soft-drink', 'milkshake'],
        ];
        foreach ($map as $slug => $recs) {
            $p[$slug]->recommendations()->sync(collect($recs)->mapWithKeys(fn ($r, $i) => [$p[$r]->id => ['sort' => $i]])->all());
        }
    }
}
