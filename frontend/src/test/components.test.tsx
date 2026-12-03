import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuantityStepper } from '@/components/ui';
import { OptionCard } from '@/features/builder/OptionCard';
import { FoodStack } from '@/food/FoodStack';
import type { BuilderGroup, BuilderOption } from '@/types/api';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;

const option: BuilderOption = {
  id: 7, ingredient_id: 7, name: 'Aged Cheddar', description: null, kind: 'cheese', price: 100, calories: 80, protein_g: 5, carbs_g: 0, fat_g: 7,
  is_default: false, default_quantity: 0, min_quantity: 0, max_quantity: 3, is_removable: true, is_reorderable: true, layer_order: 30, portions_per_unit: 1,
  available: true, low_stock: false, allergens: ['milk'], dietary: [], visual: { shape: 'cheese_slice', color: '#F5B83D' }, animation: null, image: null,
};
const group: BuilderGroup = { id: 1, name: 'Cheese', description: null, step: 'cheese', selection: 'multiple', min_select: 0, max_select: 2, free_selections: 0, required: false, options: [option] };

describe('OptionCard', () => {
  it('shows price/calorie impact and allergen, and toggles on click', () => {
    const onChange = vi.fn();
    render(<OptionCard option={option} group={group} quantity={0} delta={100} currency="USD" allergenNames={{ milk: 'Milk' }} hasIssue={false} onChange={onChange} />);
    const btn = screen.getByRole('checkbox', { name: /Aged Cheddar/ });
    expect(btn).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('+$1.00')).toBeInTheDocument();
    expect(screen.getByText('Milk')).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('cannot select an unavailable ingredient', () => {
    const onChange = vi.fn();
    render(<OptionCard option={{ ...option, available: false }} group={group} quantity={0} delta={100} currency="USD" allergenNames={{}} hasIssue={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Aged Cheddar/ }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('offers a quantity stepper once selected', () => {
    const onChange = vi.fn();
    render(<OptionCard option={option} group={group} quantity={2} delta={100} currency="USD" allergenNames={{}} hasIssue={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Aged Cheddar' }));
    expect(onChange).toHaveBeenCalledWith(3);
  });
});

describe('QuantityStepper', () => {
  it('respects min and max', () => {
    const onChange = vi.fn();
    render(<QuantityStepper label="Qty" value={3} min={1} max={3} onChange={onChange} />);
    expect(screen.getByRole('button', { name: '+ Qty' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '− Qty' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });
});

describe('FoodStack', () => {
  it('describes its layers (incl. quantities) for screen readers', () => {
    render(<FoodStack layers={[
      { id: 1, name: 'Bun', quantity: 1, visual: { shape: 'bun', color: '#E9A23B' } },
      { id: 2, name: 'Cheddar', quantity: 2, visual: { shape: 'cheese_slice', color: '#F5B83D' } },
    ]} />);
    expect(screen.getByRole('img', { name: 'Bun, Cheddar ×2' })).toBeInTheDocument();
  });
});
