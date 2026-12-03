# The Food Builder

The builder is a **data-driven Food Composition Engine**. No product is hard-coded. Restaurant
staff configure products in the admin, and the same engine runs in two places:

| Where | File | Role |
|---|---|---|
| Server | `backend/app/Services/Builder/ConfigurationResolver.php` | **Authoritative**: validation, pricing, snapshots |
| Browser | `frontend/src/builder/engine.ts` | Instant feedback: price, calories, layers, rule messages |

Both are tested against `shared/fixtures/pricing-cases.json`; if they ever disagree, a test fails.

## Data model

```
Product ─┬─ ProductOptionGroup (a builder step: "Cheese", min/max, single/multiple)
         │     └─ ProductOption (an ingredient or a plain choice, with product-specific rules)
         │           └─ Ingredient (restaurant-wide: price, nutrition, allergens, stock, visual, animation)
         ├─ ProductOptionRule  (excludes / requires between two options)
         ├─ ProductPreset      ("Chef's build" configurations)
         └─ ComboSlot ─ ComboSlotProduct (for meals: each slot accepts certain products)
```

### Ingredient (library)
Name (en/ar), kind (`bread`, `protein`, `cheese`, `vegetable`, `sauce`, `extra`, `topping`,
`drink`, `side`, `base`), default price, calories and macros, allergens, dietary tags,
availability, stock tracking (portions + low-stock threshold), **visual** and **animation**.

### Option group (step)
| Field | Meaning |
|---|---|
| `step` | `base`, `size`, `protein`, `cheese`, `toppings`, `sauce`, `extras`, `preparation`, `drink`, `side` (drives step order and labels) |
| `selection` | `single` (radio, at most one) or `multiple` |
| `min_select` / `max_select` | how many *different* options must/can be chosen (e.g. "choose exactly one bun" = single, min 1; "up to 3 sauces" = multiple, max 3) |
| `free_selections` | the cheapest N *charged units* in this group are free ("first extra sauce free") |

### Product option
| Field | Meaning |
|---|---|
| `ingredient_id` | the ingredient, or `null` for a plain choice such as "Large" or "Well done" (`name` required) |
| `price` / `calories` | per-product override; `null` uses the ingredient's values |
| `is_default` + `default_quantity` | included in the base recipe; these units are **free** |
| `min_quantity` / `max_quantity` | per-option quantity limits (e.g. extra chicken max 3) |
| `is_removable` | `false` → the customer can't remove it (e.g. the bun) |
| `is_reorderable` | `false` → the layer can't be moved in the stack |
| `layer_order` | stack position (0 = bottom); admins drag layers in the composition editor |
| `portions_per_unit` | inventory consumption per unit |
| `visual_override` | product-specific visual tweaks merged over the ingredient's visual |

## Configuration format

A configuration is the **complete state** of one item. Options that are absent have quantity 0.

```json
{
  "options": [ { "id": 1, "qty": 1 }, { "id": 4, "qty": 1 }, { "id": 7, "qty": 2 } ],
  "layers": [1, 18, 4, 7],
  "slots": [ { "slot_id": 3, "product_id": 9, "configuration": { "options": [] } } ]
}
```

- `options`: option ids and quantities. Prices and names are **never** sent by the client.
- `layers` (optional): visual order bottom→top. Ids of options that are no longer selected are
  ignored. Newly selected layers are inserted at their default slot (right after the closest
  preceding default neighbour). Non-reorderable layers must stay at their default index, otherwise
  the issue `layer_order_invalid` is raised.
- `slots` (combos only): the product chosen for each slot plus its own configuration.

The server returns a **normalised** configuration (sorted, with resolved layer order). That is
what's stored on cart items, order items, saved creations and share links.

## Pricing

```
unit price = product.base_price
           + Σ options  price × max(0, quantity − included_quantity)
           − free selections (cheapest charged units per group)
           + Σ combo slots (slot extra_price + slot product's option charges)   // slot base price is not charged

included_quantity = is_default ? default_quantity : 0
line total = unit price × item quantity
```

Removing a default ingredient is **not refunded** (common restaurant practice).

Worked examples from the shared fixture (base $8.00, beef default ×1, tomato and lettuce default,
house sauce default, sauces group has 1 free selection):

| Build | Charged | Unit |
|---|---|---|
| Defaults | – | **$8.00** |
| + Cheddar ×2 ($1) + Bacon ($2) | 2×1.00 + 2.00 | **$12.00** |
| Remove tomato | – (no refund) | **$8.00** |
| Beef ×3 (1 included, $3.50) | 2×3.50 | **$15.00** |
| + BBQ sauce ($0.50) | first extra sauce free | **$8.00** |
| + BBQ ($0.50) + Truffle ($1.50) | cheapest (BBQ) free → 1.50 | **$9.50** |

Order totals (server only) are covered in `OrderTotals`:
`subtotal − discount + delivery (− free-delivery) + tax (if exclusive)`. Tax is configured in basis
points, inclusive or exclusive, optionally on delivery.

## Rules and validation

The resolver collects **all** issues (never just the first), each with a code, a localised message
and the related option id:

| Code | When |
|---|---|
| `option_unknown` | id not on this product (e.g. removed since the item was saved) |
| `option_unavailable` | option disabled by staff |
| `ingredient_unavailable` | ingredient disabled, deleted, or not enough stock for `qty × portions × item quantity` (message: *"Avocado is no longer available. Please choose another option."*) |
| `option_required` | a non-removable option (or one with `min_quantity`) was removed |
| `quantity_too_high` | above `max_quantity`, or > 1 in a single-select group |
| `group_min` / `group_max` | too few / too many different options in a step |
| `rule_excludes` | two excluded options together (e.g. vegan cheese + cheddar) |
| `rule_requires` | an option without its required partner (e.g. jalapeños require spicy mayo) |
| `layer_order_invalid` | a fixed layer was moved |
| `slot_invalid` | combo slot product not allowed |

Unavailable items stay in the cart with their issues so customers can fix them instead of losing
them silently. Re-ordering an old order reports exactly which items need attention.

## Visual layering

Each selected option with an ingredient that has a `visual` becomes a **layer**:

```json
{ "option_id": 7, "ingredient_id": 10, "name": "Aged Cheddar", "kind": "cheese",
  "quantity": 2, "position": 3,
  "visual": { "shape": "cheese_slice", "color": "#F5B83D", "accent": "#DA9418", "height": 4, "overlap": 2 },
  "animation": { "preset": "drop", "duration": 0.55, "intensity": 1 } }
```

### Visual schema (validated server-side, `App\Support\Validation\Rules::visual()`)

| Field | Range | Effect |
|---|---|---|
| `shape` | see list | procedural drawing (bun, bread, patty, chicken_fillet, crispy_chicken, cheese_slice, lettuce, tomato, onion, pickles, jalapeno, sauce, bacon, avocado, mushroom, egg, tortilla, pizza_base, topping_scatter, liquid, ice, cream, fries, generic…) |
| `color`, `accent` | `#RRGGBB` | top face / edge colour |
| `height` | 2–80 | thickness (px at the reference size) |
| `width` | 40–120 | % of base width |
| `scale` | 0.5–1.5 | overall size |
| `rotation` | −30–30 | degrees |
| `offset_x`, `offset_y` | −40–40 | nudge |
| `overlap` | 0–30 | px tucked under the layer above (cheese drapes, sauces) |
| `shadow` | 0–1 | drop shadow strength |
| `tilt` | −15–15 | reserved per-layer tilt |
| `pattern` | `none`, `seeds`, `grill`, `dots` | surface pattern: `seeds` (sesame) is rendered; `grill` and `dots` are accepted and reserved for future renderers |
| `visible` | bool | hide a layer visually while keeping it in the order |

**Split shapes.** `bun` and `bread` render as a base at their layer position plus a crown that
always sits on top, so one "Brioche Bun" option yields both halves.

**Quantity.** A layer with quantity *n* renders *n* slices, so the food physically gets taller.
Each extra slice animates in individually.

### Renderer (frontend `src/food`)

`FoodStack` takes layers and a **layout**:

| Layout | Templates | Rendering |
|---|---|---|
| `stack` | burger, sandwich | absolutely positioned slices; heights accumulate bottom→top |
| `wrap` | wrap | cut cross-section with fillings as proportional bands |
| `radial` | pizza | base disc + sauce/cheese discs + scattered toppings |
| `bowl` | salad | radial inside a bowl |
| `cup` | drink | glass with fill, ice cubes, cream dome, drizzle, scatter |
| `plate` | side, dessert | plate with fries pile, drizzles and toppings |

The turntable: surface details are positioned by polar angle θ + rotation. Dragging horizontally
spins them, dragging vertically changes the view tilt (ellipse ratio). Arrow keys and buttons do
the same for keyboard users. The angle is quantised to about 1° so React re-renders only when the
picture changes.

## Animation

Animations are **structured data** (`{preset, duration, delay, intensity}`) chosen per ingredient
in the admin; nothing user-supplied is executed. `src/animations/presets.ts` maps presets to
transform/opacity keyframes with springs:

`drop · slide · pop · bounce · fade · rotate · scale · float · shake · flip · spring`

- **Add:** the slice enters with its preset and springs into its slot.
- **Remove:** it lifts up, tilts and fades, while the remaining slices spring to their new heights.
- **Reorder:** each slice animates `y` to its new position (spring).
- Direction flips in RTL. With `prefers-reduced-motion`, or on ≤2-core devices, everything becomes
  short fades.

## Builder UX

- **Steps:** derived from the product's groups in cooking order plus a **Review** step with a
  "Your creation is ready" summary, nutrition and allergens.
- **Build timeline:** progress dots under the visual.
- **Feedback:** a floating "+$1.00 · +80 kcal" chip on the option, and the related layer lifts briefly.
- **Surprise me:** `randomConfiguration()` retries until the engine reports zero issues, then the
  food re-assembles from the bottom.
- **Chef's builds:** presets from the admin; applying one re-assembles the food.
- **Start over:** confirmation, then back to the default recipe.
- **Layers drawer:** drag (or ↑/↓ buttons) to reorder; fixed layers are locked.
- **Resilience:** drafts are kept in `sessionStorage` keyed by product and `config_version`; the
  payload refreshes on window focus so stock changes appear while building. Server issues returned
  on add-to-cart are shown inline.
- **Analytics** (with consent only): `builder_opened`, `ingredient_added/removed/quantity_changed/reordered`,
  `preset_applied`, `surprise_me`, `builder_completed`, `builder_abandoned`, `add_to_cart`, `build_shared`.

## Snapshots and versioning

On order placement every item stores:
- `configuration`: the normalised input (for re-order and edit)
- `snapshot`: product name, slug, template/layout, `config_version`, base/options/unit price,
  every selected option with name/quantity/default quantity/unit and total price/change, the full
  layer stack with visuals, combo slots, nutrition and allergens
- `order_item_options` rows: one per selected or removed option, for analytics

`products.config_version` increments on every builder change, so drafts and old snapshots can tell
which version they were built against.

## Adding a new template

1. Add a case to `App\Enums\BuilderTemplate` and map it to a layout in `layout()`.
2. If the layout is new, add a view in `frontend/src/food/FoodStack.tsx` (see `CupView` for a
   compact example) and any new shapes in `shapes.tsx`, plus their names in `Rules::SHAPES`.
3. Create ingredients with visuals and a product with groups. No engine changes are needed:
   pricing, rules, stock and snapshots are template-agnostic.
