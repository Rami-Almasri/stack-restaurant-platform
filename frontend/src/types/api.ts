/**
 * Types mirroring the Laravel API resources (backend/app/Http/Resources). Money is always an
 * integer amount of minor units (cents). Keep in sync with API.md.
 */

export type Locale = 'en' | 'ar';
export type Layout = 'stack' | 'wrap' | 'radial' | 'bowl' | 'cup' | 'plate';
export type Template = 'burger' | 'sandwich' | 'wrap' | 'pizza' | 'salad' | 'drink' | 'dessert' | 'side' | 'none';
export type Dietary = 'vegetarian' | 'vegan' | 'halal' | 'spicy' | 'gluten_free';
export type OrderType = 'delivery' | 'pickup' | 'dine_in';
export type OrderStatus =
  | 'pending' | 'confirmed' | 'preparing' | 'ready' | 'out_for_delivery'
  | 'delivered' | 'cancelled' | 'rejected' | 'refunded';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type Role = 'customer' | 'admin' | 'manager' | 'kitchen' | 'driver';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
  meta?: PageMeta;
}
export interface PageMeta { current_page: number; last_page: number; per_page: number; total: number }

export interface ImageSet { src: string; srcset: string | null }

// ── Food Composition Engine ────────────────────────────────────────────────────────────
export type Shape =
  | 'bun' | 'bread' | 'bun_top' | 'bun_bottom' | 'bread_slice' | 'patty' | 'chicken_fillet' | 'crispy_chicken'
  | 'cheese_slice' | 'melted_cheese' | 'lettuce' | 'tomato' | 'onion' | 'pickles' | 'sauce' | 'bacon' | 'avocado'
  | 'jalapeno' | 'mushroom' | 'egg' | 'tortilla' | 'pizza_base' | 'topping_scatter' | 'bowl_leaf' | 'liquid'
  | 'ice' | 'cream' | 'fries' | 'generic';

export type AnimationPreset = 'drop' | 'slide' | 'pop' | 'bounce' | 'fade' | 'rotate' | 'scale' | 'float' | 'shake' | 'flip' | 'spring';

/** Structured visual definition of an ingredient layer (validated server-side, see BUILDER.md). */
export interface Visual {
  shape: Shape;
  color?: string;
  accent?: string;
  height?: number;     // px thickness at scale 1
  width?: number;      // % of the base width
  scale?: number;
  rotation?: number;   // deg
  offset_x?: number;
  offset_y?: number;
  overlap?: number;    // px tucked under the layer above
  shadow?: number;     // 0..1
  tilt?: number;       // deg
  visible?: boolean;
  pattern?: 'none' | 'seeds' | 'grill' | 'dots';
}
export interface AnimationConfig { preset: AnimationPreset; duration?: number; delay?: number; intensity?: number }

export interface BuilderOption {
  id: number;
  ingredient_id: number | null;
  name: string;
  description: string | null;
  kind: string | null;
  price: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  is_default: boolean;
  default_quantity: number;
  min_quantity: number;
  max_quantity: number;
  is_removable: boolean;
  is_reorderable: boolean;
  layer_order: number;
  portions_per_unit: number;
  available: boolean;
  low_stock: boolean;
  allergens: string[];
  dietary: Dietary[];
  visual: Visual | null;
  animation: AnimationConfig | null;
  image: ImageSet | null;
}

export type Step = 'base' | 'size' | 'protein' | 'cheese' | 'toppings' | 'sauce' | 'extras' | 'preparation' | 'drink' | 'side';

export interface BuilderGroup {
  id: number;
  name: string;
  description: string | null;
  step: Step;
  selection: 'single' | 'multiple';
  min_select: number;
  max_select: number | null;
  free_selections: number;
  required: boolean;
  options: BuilderOption[];
}

export interface BuilderRule { type: 'excludes' | 'requires'; option_id: number; target_option_id: number; message: string | null }

export interface Configuration {
  options: { id: number; qty: number }[];
  layers?: number[];
  slots?: { slot_id: number; product_id: number; configuration: Configuration }[];
}

export interface BuilderPreset { id: number; name: string; description: string | null; configuration: Configuration; is_chef_pick: boolean }

export interface ComboChoice { product_id: number; extra_price: number; is_default: boolean; product: BuilderProduct }
export interface ComboSlot { id: number; name: string; choices: ComboChoice[] }

export interface BuilderProduct {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  type: 'item' | 'combo';
  template: Template;
  layout: Layout;
  is_customizable: boolean;
  base_price: number;
  compare_at_price: number | null;
  base_calories: number;
  config_version: number;
  available: boolean;
  image: ImageSet | null;
  groups: BuilderGroup[];
  rules: BuilderRule[];
  presets: BuilderPreset[];
  slots: ComboSlot[];
  default_configuration: Configuration;
}

/** A rendered layer of the visual stack (server snapshot or client engine output). */
export interface Layer {
  option_id: number;
  ingredient_id: number;
  name: string;
  kind: string | null;
  quantity: number;
  position: number;
  visual: Visual;
  animation: AnimationConfig | null;
}

export interface Issue { code: string; message: string; option_id?: number | null }

// ── Catalog ────────────────────────────────────────────────────────────────────────────
export interface Category { id: number; slug: string; name: string; description: string | null; icon: string | null; image: ImageSet | null; products_count?: number }

export interface ProductCard {
  id: number;
  slug: string;
  category: { id: number; slug: string; name: string } | null;
  name: string;
  short_description: string | null;
  type: 'item' | 'combo';
  template: Template;
  layout: Layout;
  price: number;
  compare_at_price: number | null;
  calories: number;
  protein_g: number;
  allergens: string[];
  image: ImageSet | null;
  is_customizable: boolean;
  is_featured: boolean;
  is_popular: boolean;
  is_new: boolean;
  dietary: Dietary[];
  rating: { average: number; count: number } | null;
  available: boolean;
  prep_time_minutes: number;
  preview_layers: { kind: string | null; quantity: number; visual: Visual }[];
}

export interface ProductDetail extends ProductCard {
  description: string | null;
  nutrition: Nutrition;
  ingredients: { name: string; quantity: number; step: Step }[];
  layers: Layer[];
  seo: { title: string | null; description: string | null };
  recommendations: ProductCard[];
}

export interface Nutrition { calories: number; protein_g: number; carbs_g: number; fat_g: number }
export interface Allergen { code: string; name: string; icon: string | null }
export interface Review { id: number; rating: number; comment: string | null; author: string | null; verified: boolean; created_at: string }

// ── Restaurant ─────────────────────────────────────────────────────────────────────────
export interface DeliveryZone { id: number; name: string; fee: number; min_order_amount: number; free_delivery_over: number | null; max_distance_km: number | null; extra_minutes: number }
export interface DayHours { date?: string; day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean; note?: string | null }

export interface Restaurant {
  id: number;
  name: string;
  slug: string;
  tagline: string | null;
  description: string | null;
  logo: ImageSet | null;
  currency: string;
  default_locale: Locale;
  timezone: string;
  contact: { phone: string | null; email: string | null; address: string | null; city: string | null; country: string | null };
  location: { latitude: number | null; longitude: number | null };
  branding: { primary?: string; secondary?: string; radius?: 'none' | 'sm' | 'md' | 'lg' | 'full'; font?: string; button_style?: 'solid' | 'outline' | 'soft' };
  social: Record<string, string>;
  is_open: boolean;
  accepting_orders: boolean;
  next_opening: string | null;
  opening_hours: DayHours[];
  upcoming_hours: DayHours[];
  order_types: OrderType[];
  min_order_amount: number;
  prep_time_minutes: number;
  delivery_time_minutes: number;
  scheduling: { enabled: boolean; max_days: number };
  tax: { rate_bps: number; inclusive: boolean; on_delivery: boolean };
  delivery_zones: DeliveryZone[];
  payment_methods: { key: string; requires_prepayment: boolean }[];
  realtime: { key: string; host: string; port: number; scheme: string } | null;
}

// ── Cart ───────────────────────────────────────────────────────────────────────────────
export interface Change { name: string; quantity: number; change: 'added' | 'removed' | 'extra' | 'reduced' | 'chosen'; step: Step; price: number }

export interface CartLine {
  id: number;
  product: { id: number; slug: string; name: string; image: ImageSet | null; template: Template; layout: Layout; is_customizable: boolean; category_slug: string | null };
  quantity: number;
  configuration: Configuration;
  notes: string | null;
  unit_price: number | null;
  line_total: number | null;
  nutrition: Nutrition | null;
  allergens: string[];
  changes: Change[];
  layers: Layer[];
  slots: { name: string; product: string; changes: Change[]; layers: Layer[] }[];
  issues: Issue[];
}

export interface Totals { subtotal: number; discount: number; delivery_fee: number; delivery_discount: number; tax: number; tax_rate_bps: number; tax_inclusive: boolean; total: number }

export interface Quote {
  totals: Totals;
  minimum_order: number;
  meets_minimum: boolean;
  coupon: { code: string; type: string; description: string | null; discount: number; free_delivery: boolean } | null;
  coupon_error: { code: string; message: string } | null;
  delivery_zone: { id: number; name: string; fee: number } | null;
  delivery_error: { code: string; message: string } | null;
}

export interface Cart {
  token: string | null;
  items: CartLine[];
  saved_for_later: CartLine[];
  item_count: number;
  coupon_code: string | null;
  quote: Quote | null;
  has_issues: boolean;
  added_item_id?: number;
}

// ── Orders ─────────────────────────────────────────────────────────────────────────────
export interface OrderItemChange { option_id: number; ingredient_id: number | null; step: Step; name: string; quantity: number; default_quantity: number; unit_price: number; total_price: number; change: string }

export interface OrderItem {
  id: number;
  product_id: number | null;
  product_name: string;
  product_slug: string;
  quantity: number;
  base_price: number;
  options_price: number;
  unit_price: number;
  line_total: number;
  calories: number;
  notes: string | null;
  configuration: Configuration;
  layout: Layout;
  changes: OrderItemChange[];
  options: OrderItemChange[];
  layers: Layer[];
  slots: { name: string; product_name: string; changes: OrderItemChange[]; layers: Layer[] }[];
  allergens: string[];
}

export interface Address {
  id: number;
  label: 'home' | 'work' | 'other';
  recipient_name: string;
  phone: string;
  line1: string;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  city: string | null;
  notes: string | null;
  delivery_instructions: string | null;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
}

export interface Order {
  id: number;
  number: string;
  tracking_token: string;
  status: OrderStatus;
  type: OrderType;
  payment_method: string;
  payment_status: PaymentStatus;
  customer_name: string;
  customer_phone: string;
  delivery_address: Partial<Address> | null;
  table_number: string | null;
  currency: string;
  subtotal: number;
  discount_total: number;
  delivery_fee: number;
  tax_total: number;
  total: number;
  coupon_code: string | null;
  notes: string | null;
  scheduled_for: string | null;
  placed_at: string;
  estimated_ready_at: string | null;
  estimated_delivery_at: string | null;
  cancellation_reason: string | null;
  can_cancel: boolean;
  checkout_url?: string | null;
  items?: OrderItem[];
  timeline?: { status: OrderStatus; at: string }[];
  reviewable: boolean;
}

export interface AdminOrder extends Order {
  customer_email: string | null;
  user_id: number | null;
  priority: 'normal' | 'high';
  internal_notes: string | null;
  pricing_breakdown: Quote | null;
  driver: { id: number; name: string; phone: string | null } | null;
  zone: string | null;
  payments?: { provider: string; status: PaymentStatus; amount: number; reference: string | null; paid_at: string | null }[];
  history?: { from: OrderStatus | null; to: OrderStatus; by: string | null; note: string | null; at: string }[];
}

export interface KitchenInstruction { name: string; quantity: number; change: string; step: Step }
export interface KitchenOrder {
  id: number;
  number: string;
  status: OrderStatus;
  type: OrderType;
  priority: 'normal' | 'high';
  customer_name: string;
  table_number: string | null;
  notes: string | null;
  payment_method: string;
  payment_status: PaymentStatus;
  total: number;
  currency: string;
  placed_at: string;
  scheduled_for: string | null;
  estimated_ready_at: string | null;
  confirmed_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  items: { id: number; quantity: number; name: string; notes: string | null; instructions: KitchenInstruction[]; layers: string[]; slots: { name: string; product_name: string; instructions: KitchenInstruction[] }[] }[];
}

// ── Users ──────────────────────────────────────────────────────────────────────────────
export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  is_staff: boolean;
  permissions: string[];
  locale: Locale;
  email_verified: boolean;
  marketing_opt_in: boolean;
  notification_preferences: { email: boolean; push: boolean; whatsapp: boolean };
}

export interface SavedBuild {
  id: number;
  name: string;
  share_token: string;
  is_favorite: boolean;
  configuration: Configuration;
  product: { id: number; slug: string; name: string; image: ImageSet | null; category_slug: string | null };
  author: string | null;
  created_at: string;
}

export interface AppNotification { id: string; data: Record<string, unknown> & { title?: string }; read: boolean; created_at: string }

export interface SeoMeta { title: string; description: string; canonical: string; image: string; type: string; robots: string; json_ld: Record<string, unknown>[] }
