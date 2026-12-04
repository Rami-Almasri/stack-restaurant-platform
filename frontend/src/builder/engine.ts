import type { BuilderGroup, BuilderOption, BuilderProduct, Configuration, Issue, Layer, Nutrition } from '@/types/api';

/**
 * Client-side Food Composition Engine — a faithful port of
 * backend/app/Services/Builder/ConfigurationResolver.php used for instant feedback (price,
 * calories, layers, rule messages) while the customer builds. It is NEVER authoritative: the
 * server re-resolves every configuration on add-to-cart and at checkout.
 * Both engines are tested against shared/fixtures/pricing-cases.json.
 */

export type Quantities = Record<number, number>;
export type ChangeKind = 'added' | 'removed' | 'replaced' | 'extra' | 'reduced' | 'default' | 'chosen' | 'none';

export interface Line {
  option: BuilderOption;
  group: BuilderGroup;
  quantity: number;
  included: number;
  charged: number;
  unitPrice: number;
  total: number;
  calories: number;
  change: ChangeKind;
}

export interface ResolvedSlot { slotId: number; slotName: string; productId: number; extraPrice: number; resolved: Resolved }

export interface Resolved {
  basePrice: number;
  optionsPrice: number;
  unitPrice: number;
  lines: Line[];
  layers: Layer[];
  layerOrder: number[];
  issues: Issue[];
  nutrition: Nutrition;
  allergens: string[];
  slots: ResolvedSlot[];
  configuration: Configuration;
}

export interface Messages {
  optionRequired: (option: string) => string;
  quantityTooHigh: (option: string, max: number) => string;
  ingredientUnavailable: (ingredient: string) => string;
  groupChooseOne: (group: string) => string;
  groupMin: (group: string, min: number) => string;
  groupMax: (group: string, max: number) => string;
  ruleExcludes: (a: string, b: string) => string;
  ruleRequires: (a: string, b: string) => string;
  layerOrderInvalid: () => string;
  optionUnknown: () => string;
}

export const defaultMessages: Messages = {
  optionRequired: (o) => `${o} can't be removed from this item.`,
  quantityTooHigh: (o, m) => `You can add up to ${m} × ${o}.`,
  ingredientUnavailable: (i) => `${i} is no longer available. Please choose another option.`,
  groupChooseOne: (g) => `Please choose your ${g}.`,
  groupMin: (g, m) => `Choose at least ${m} from ${g}.`,
  groupMax: (g, m) => `You can choose up to ${m} from ${g}.`,
  ruleExcludes: (a, b) => `${a} can't be combined with ${b}.`,
  ruleRequires: (a, b) => `${a} requires ${b}.`,
  layerOrderInvalid: () => `That layer can't be moved.`,
  optionUnknown: () => `One of your choices is no longer on the menu. Please review your item.`,
};

export function allOptions(product: BuilderProduct): { option: BuilderOption; group: BuilderGroup }[] {
  return product.groups.flatMap((group) => group.options.map((option) => ({ option, group })));
}

export function toQuantities(config: Configuration | null | undefined): Quantities {
  const q: Quantities = {};
  for (const o of config?.options ?? []) q[o.id] = o.qty;
  return q;
}

export function included(option: BuilderOption): number {
  return option.is_default ? option.default_quantity : 0;
}

function classify(qty: number, inc: number, single: boolean): ChangeKind {
  if (qty === 0 && inc > 0) return 'removed';
  if (qty === 0) return 'none';
  if (inc === 0) return single ? 'chosen' : 'added';
  if (qty > inc) return 'extra';
  if (qty < inc) return 'reduced';
  return 'default';
}

function hasVisual(option: BuilderOption): boolean {
  return option.ingredient_id !== null && option.visual !== null;
}

/** Default bottom→top order: layer_order, then admin sort (array position), then id. */
export function defaultLayerOrder(product: BuilderProduct, q: Quantities): number[] {
  const sortIndex = new Map<number, number>();
  for (const g of product.groups) g.options.forEach((o, i) => sortIndex.set(o.id, i));
  return allOptions(product)
    .map((x) => x.option)
    .filter((o) => (q[o.id] ?? 0) > 0 && hasVisual(o))
    .sort((a, b) => a.layer_order - b.layer_order || (sortIndex.get(a.id)! - sortIndex.get(b.id)!) || a.id - b.id)
    .map((o) => o.id);
}

function insertAtDefault(order: number[], id: number, def: number[]): number[] {
  const idx = def.indexOf(id);
  for (let i = idx - 1; i >= 0; i--) {
    const pos = order.indexOf(def[i]);
    if (pos !== -1) return [...order.slice(0, pos + 1), id, ...order.slice(pos + 1)];
  }
  return [id, ...order];
}

/** Normalise a requested layer order exactly like the server (drop stale ids, insert new ones). */
export function normalizeLayerOrder(product: BuilderProduct, q: Quantities, requested?: number[] | null): { order: number[]; valid: boolean } {
  const def = defaultLayerOrder(product, q);
  if (!requested || requested.length === 0) return { order: def, valid: true };
  let req = requested.filter((id) => def.includes(id));
  if (new Set(req).size !== req.length) return { order: def, valid: false };
  for (const id of def) if (!req.includes(id)) req = insertAtDefault(req, id, def);
  const byId = new Map(allOptions(product).map((x) => [x.option.id, x.option]));
  for (let i = 0; i < def.length; i++) {
    if (!byId.get(def[i])!.is_reorderable && req[i] !== def[i]) return { order: def, valid: false };
  }
  return { order: req, valid: true };
}

export function resolve(product: BuilderProduct, config: Configuration | null | undefined, itemQuantity = 1, messages: Messages = defaultMessages): Resolved {
  const cfg = config ?? product.default_configuration;
  const q = toQuantities(cfg);
  const issues: Issue[] = [];
  const known = new Map(allOptions(product).map((x) => [x.option.id, x]));

  for (const o of cfg.options) {
    if (!known.has(o.id)) issues.push({ code: 'option_unknown', message: messages.optionUnknown(), option_id: o.id });
  }

  let lines: Line[] = allOptions(product).map(({ option, group }) => {
    const qty = q[option.id] ?? 0;
    if (qty > option.max_quantity) issues.push({ code: 'quantity_too_high', message: messages.quantityTooHigh(option.name, option.max_quantity), option_id: option.id });
    const mustKeep = !option.is_removable || option.min_quantity > 0;
    if (mustKeep && qty < Math.max(1, option.min_quantity)) issues.push({ code: 'option_required', message: messages.optionRequired(option.name), option_id: option.id });
    if (qty > 0 && option.ingredient_id !== null && !option.available) {
      issues.push({ code: 'ingredient_unavailable', message: messages.ingredientUnavailable(option.name), option_id: option.id });
    }
    const inc = included(option);
    const charged = Math.max(0, qty - inc);
    return {
      option, group, quantity: qty, included: inc, charged, unitPrice: option.price,
      total: charged * option.price, calories: qty * option.calories,
      change: classify(qty, inc, group.selection === 'single'),
    };
  });

  for (const group of product.groups) {
    const groupLines = lines.filter((l) => l.group.id === group.id);
    const selected = groupLines.filter((l) => l.quantity > 0).length;
    if (selected < group.min_select) {
      issues.push({
        code: 'group_min',
        message: group.min_select === 1 && group.selection === 'single' ? messages.groupChooseOne(group.name) : messages.groupMin(group.name, group.min_select),
      });
    }
    const max = group.selection === 'single' ? 1 : group.max_select;
    if (max !== null && selected > max) issues.push({ code: 'group_max', message: messages.groupMax(group.name, max) });
    if (group.selection === 'single') {
      for (const l of groupLines) if (l.quantity > 1) issues.push({ code: 'quantity_too_high', message: messages.quantityTooHigh(l.option.name, 1), option_id: l.option.id });
    }
    // A default swapped for another choice in a pick-one step is "replaced", not "removed".
    if (group.selection === 'single' && groupLines.some((l) => l.change === 'chosen')) {
      lines = lines.map((l) => (l.group.id === group.id && l.change === 'removed' ? { ...l, change: 'replaced' } : l));
    }
    if (group.free_selections > 0) lines = applyFreeSelections(lines, group.id, group.free_selections);
  }

  for (const rule of product.rules) {
    const a = q[rule.option_id] ?? 0;
    const b = q[rule.target_option_id] ?? 0;
    const aName = known.get(rule.option_id)?.option.name ?? '';
    const bName = known.get(rule.target_option_id)?.option.name ?? '';
    if (rule.type === 'excludes' && a > 0 && b > 0) issues.push({ code: 'rule_excludes', message: rule.message ?? messages.ruleExcludes(aName, bName), option_id: rule.option_id });
    if (rule.type === 'requires' && a > 0 && b === 0) issues.push({ code: 'rule_requires', message: rule.message ?? messages.ruleRequires(aName, bName), option_id: rule.option_id });
  }

  const { order, valid } = normalizeLayerOrder(product, q, cfg.layers);
  if (!valid) issues.push({ code: 'layer_order_invalid', message: messages.layerOrderInvalid() });
  const layers: Layer[] = order.map((id, position) => {
    const o = known.get(id)!.option;
    return { option_id: id, ingredient_id: o.ingredient_id!, name: o.name, kind: o.kind, quantity: q[id], position, visual: o.visual!, animation: o.animation };
  });

  // Combos: each slot resolves its chosen product; slot product base price is not charged.
  const slots: ResolvedSlot[] = [];
  let slotPrice = 0;
  if (product.type === 'combo') {
    for (const slot of product.slots) {
      const entry = cfg.slots?.find((s) => s.slot_id === slot.id);
      const choice = entry ? slot.choices.find((c) => c.product_id === entry.product_id) : slot.choices.find((c) => c.is_default) ?? slot.choices[0];
      if (!choice) continue;
      const r = resolve(choice.product, entry?.configuration ?? null, itemQuantity, messages);
      issues.push(...r.issues);
      slots.push({ slotId: slot.id, slotName: slot.name, productId: choice.product_id, extraPrice: choice.extra_price, resolved: r });
      slotPrice += choice.extra_price + r.optionsPrice;
    }
  }

  const optionsPrice = lines.reduce((s, l) => s + l.total, 0) + slotPrice;
  const nutrition = lines.reduce<Nutrition>((n, l) => ({
    calories: n.calories + l.calories,
    protein_g: n.protein_g + l.quantity * l.option.protein_g,
    carbs_g: n.carbs_g + l.quantity * l.option.carbs_g,
    fat_g: n.fat_g + l.quantity * l.option.fat_g,
  }), { calories: product.base_calories, protein_g: 0, carbs_g: 0, fat_g: 0 });
  for (const s of slots) {
    nutrition.calories += s.resolved.nutrition.calories;
    nutrition.protein_g += s.resolved.nutrition.protein_g;
    nutrition.carbs_g += s.resolved.nutrition.carbs_g;
    nutrition.fat_g += s.resolved.nutrition.fat_g;
  }
  const round1 = (n: number) => Math.round(n * 10) / 10;

  const allergens = new Set<string>();
  for (const l of lines) if (l.quantity > 0) l.option.allergens.forEach((a) => allergens.add(a));
  for (const s of slots) s.resolved.allergens.forEach((a) => allergens.add(a));

  const configuration: Configuration = {
    options: Object.entries(q).filter(([, v]) => v > 0).map(([id, qty]) => ({ id: Number(id), qty })).sort((a, b) => a.id - b.id),
    layers: order,
    ...(product.type === 'combo' ? { slots: slots.map((s) => ({ slot_id: s.slotId, product_id: s.productId, configuration: s.resolved.configuration })) } : {}),
  };

  return {
    basePrice: product.base_price,
    optionsPrice,
    unitPrice: product.base_price + optionsPrice,
    lines,
    layers,
    layerOrder: order,
    issues: dedupe(issues),
    nutrition: { calories: Math.round(nutrition.calories), protein_g: round1(nutrition.protein_g), carbs_g: round1(nutrition.carbs_g), fat_g: round1(nutrition.fat_g) },
    allergens: [...allergens].sort(),
    slots,
    configuration,
  };
}

/** The cheapest N charged units in a group are free. */
function applyFreeSelections(lines: Line[], groupId: number, free: number): Line[] {
  const units: [number, number][] = [];
  lines.forEach((l, i) => {
    if (l.group.id === groupId) for (let u = 0; u < l.charged; u++) units.push([i, l.unitPrice]);
  });
  units.sort((x, y) => x[1] - y[1] || x[0] - y[0]);
  const next = lines.map((l) => ({ ...l }));
  for (const [i, price] of units.slice(0, free)) next[i].total -= price;
  return next;
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}|${i.message}|${i.option_id ?? ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ── Helpers used by the builder UI ─────────────────────────────────────────────────────

/** Marginal price of adding one more unit of an option given the current state (for "+$1.00" badges). */
export function marginalPrice(product: BuilderProduct, config: Configuration, optionId: number): number {
  const q = toQuantities(config);
  const before = resolve(product, config).optionsPrice;
  const next: Configuration = { ...config, options: Object.entries({ ...q, [optionId]: (q[optionId] ?? 0) + 1 }).map(([id, qty]) => ({ id: Number(id), qty })) };
  return resolve(product, next).optionsPrice - before;
}

/** Set an option's quantity; for single-select groups selecting one deselects the others. */
export function setQuantity(product: BuilderProduct, config: Configuration, optionId: number, qty: number): Configuration {
  const q = toQuantities(config);
  const entry = allOptions(product).find((x) => x.option.id === optionId);
  if (!entry) return config;
  if (entry.group.selection === 'single' && qty > 0) {
    for (const o of entry.group.options) delete q[o.id];
  }
  if (qty <= 0) delete q[optionId];
  else q[optionId] = Math.min(qty, entry.option.max_quantity);
  return {
    ...config,
    options: Object.entries(q).map(([id, v]) => ({ id: Number(id), qty: v })),
    layers: config.layers?.filter((id) => (q[id] ?? 0) > 0),
  };
}

/**
 * "Surprise me": a random configuration that satisfies every rule. Respects required groups,
 * max selections, availability and exclusion/dependency rules; retries until valid.
 */
export function randomConfiguration(product: BuilderProduct, rand: () => number = Math.random): Configuration {
  for (let attempt = 0; attempt < 40; attempt++) {
    let config: Configuration = { options: [] };
    for (const group of product.groups) {
      const avail = group.options.filter((o) => o.available);
      if (avail.length === 0) continue;
      const fixed = avail.filter((o) => !o.is_removable || o.min_quantity > 0);
      fixed.forEach((o) => (config = setQuantity(product, config, o.id, Math.max(1, o.min_quantity))));
      if (group.selection === 'single') {
        if (!fixed.length) config = setQuantity(product, config, avail[Math.floor(rand() * avail.length)].id, 1);
        continue;
      }
      const max = Math.min(group.max_select ?? avail.length, avail.length);
      const count = Math.max(group.min_select, Math.min(max, Math.floor(rand() * (max + 1))));
      const shuffled = [...avail].sort(() => rand() - 0.5).slice(0, count);
      for (const o of shuffled) {
        const qty = o.max_quantity > 1 && rand() < 0.25 ? 2 : 1;
        config = setQuantity(product, config, o.id, Math.min(qty, o.max_quantity));
      }
    }
    if (resolve(product, config).issues.length === 0) return config;
  }
  return product.default_configuration;
}

/** Steps shown in the builder progress bar, in cooking order, derived from the product's groups. */
export const STEP_ORDER = ['size', 'base', 'protein', 'cheese', 'toppings', 'sauce', 'extras', 'preparation', 'drink', 'side'] as const;
