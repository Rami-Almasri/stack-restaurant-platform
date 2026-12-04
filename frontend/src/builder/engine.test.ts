import { describe, expect, it } from 'vitest';
import fixture from '../../../shared/fixtures/pricing-cases.json';
import type { BuilderProduct, Configuration } from '@/types/api';
import { randomConfiguration, resolve, setQuantity } from './engine';

/**
 * Same cases as backend/tests/Feature/SharedPricingFixtureTest.php — if the two engines ever
 * disagree, one of these suites fails.
 */
type FxOption = (typeof fixture.product.groups)[number]['options'][number];

function buildProduct(): { product: BuilderProduct; ids: Record<string, number> } {
  let nextId = 1;
  const ids: Record<string, number> = {};
  const groups = fixture.product.groups.map((g, gi) => ({
    id: 100 + gi, name: g.key, description: null, step: g.step as BuilderProduct['groups'][number]['step'],
    selection: g.selection as 'single' | 'multiple', min_select: g.min_select, max_select: g.max_select, free_selections: g.free_selections,
    required: g.min_select > 0,
    options: g.options.map((o: FxOption) => {
      const id = nextId++;
      ids[o.key] = id;
      return {
        id, ingredient_id: id, name: o.key.charAt(0).toUpperCase() + o.key.slice(1), description: null, kind: null,
        price: o.price, calories: o.calories, protein_g: 0, carbs_g: 0, fat_g: 0,
        is_default: o.is_default, default_quantity: o.default_quantity, min_quantity: o.min_quantity, max_quantity: o.max_quantity,
        is_removable: o.is_removable, is_reorderable: o.is_reorderable, layer_order: o.layer_order, portions_per_unit: 1,
        available: true, low_stock: false, allergens: [], dietary: [], visual: { shape: 'generic' as const }, animation: null, image: null,
      };
    }),
  }));
  const product: BuilderProduct = {
    id: 1, slug: 'fx', name: 'Fixture', description: null, type: 'item', template: 'burger', layout: 'stack', is_customizable: true,
    base_price: fixture.product.base_price, compare_at_price: null, base_calories: fixture.product.base_calories, config_version: 1,
    available: true, image: null, groups,
    rules: fixture.product.rules.map((r) => ({ type: r.type as 'excludes' | 'requires', option_id: ids[r.option], target_option_id: ids[r.target], message: null })),
    presets: [], slots: [], default_configuration: { options: [] },
  };
  return { product, ids };
}

const { product, ids } = buildProduct();
const cfg = (byKey: Record<string, number>, layers?: string[]): Configuration => ({
  options: Object.entries(byKey).map(([k, qty]) => ({ id: ids[k], qty })),
  ...(layers ? { layers: layers.map((k) => ids[k]) } : {}),
});

describe('shared pricing fixture', () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const r = resolve(product, cfg(c.options as unknown as Record<string, number>));
      expect(r.issues.length === 0).toBe(c.expected.valid);
      if (c.expected.valid) {
        expect(r.unitPrice).toBe(c.expected.unit_price);
        expect(r.nutrition.calories).toBe(c.expected.calories);
      } else {
        expect(r.issues.map((i) => i.code)).toContain(c.expected.issue);
      }
    });
  }
});

describe('layers', () => {
  const defaults = { brioche: 1, beef: 1, tomato: 1, lettuce: 1, house: 1 };

  it('orders layers by layer_order and reflects quantity', () => {
    const r = resolve(product, cfg({ ...defaults, cheddar: 2 }));
    expect(r.layers.map((l) => l.name)).toEqual(['Brioche', 'Beef', 'Cheddar', 'Tomato', 'Lettuce', 'House']);
    expect(r.layers[2].quantity).toBe(2);
  });

  it('allows reordering reorderable layers but not the bun', () => {
    expect(resolve(product, cfg(defaults, ['brioche', 'lettuce', 'beef', 'tomato', 'house'])).issues).toHaveLength(0);
    expect(resolve(product, cfg(defaults, ['beef', 'brioche', 'tomato', 'lettuce', 'house'])).issues.map((i) => i.code)).toContain('layer_order_invalid');
  });

  it('inserts a newly added layer at its default slot', () => {
    const r = resolve(product, cfg({ ...defaults, cheddar: 1 }, ['brioche', 'lettuce', 'beef', 'tomato', 'house']));
    expect(r.layers.map((l) => l.name)).toEqual(['Brioche', 'Lettuce', 'Beef', 'Cheddar', 'Tomato', 'House']);
  });

  it('marks sold-out ingredients as an issue instead of dropping them', () => {
    const soldOut = structuredClone(product);
    soldOut.groups[5].options[0].available = false;
    const r = resolve(soldOut, cfg({ ...defaults, bacon: 1 }));
    expect(r.issues[0]).toMatchObject({ code: 'ingredient_unavailable' });
    expect(r.layers.some((l) => l.name === 'Bacon')).toBe(true);
  });
});

describe('editing helpers', () => {
  it('single-select replaces the previous choice', () => {
    const two = structuredClone(product);
    two.groups[0].options.push({ ...two.groups[0].options[0], id: 999, name: 'Sesame', is_default: false, default_quantity: 0, is_removable: true });
    const next = setQuantity(two, cfg({ brioche: 1, beef: 1 }), 999, 1);
    expect(next.options.map((o) => o.id)).toContain(999);
    expect(next.options.map((o) => o.id)).not.toContain(ids.brioche);
    // The swapped-out default is "replaced", not "removed" (kitchen tickets / analytics).
    const r = resolve(two, next);
    expect(r.lines.find((l) => l.option.id === ids.brioche)?.change).toBe('replaced');
    expect(r.lines.find((l) => l.option.id === 999)?.change).toBe('chosen');
  });

  it('caps quantity at max', () => {
    expect(setQuantity(product, cfg({ brioche: 1, beef: 1 }), ids.cheddar, 9).options.find((o) => o.id === ids.cheddar)?.qty).toBe(3);
  });

  it('surprise me always produces a valid build', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 25; i++) expect(resolve(product, randomConfiguration(product, rand)).issues).toEqual([]);
  });
});
