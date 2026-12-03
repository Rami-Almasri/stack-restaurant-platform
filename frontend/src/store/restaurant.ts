import { create } from 'zustand';
import { api } from '@/lib/api';
import type { Restaurant } from '@/types/api';

interface RestaurantState {
  restaurant: Restaurant | null;
  error: string | null;
  load: (force?: boolean) => Promise<void>;
}

/** Public restaurant settings (branding, hours, order types, payment methods). */
export const useRestaurant = create<RestaurantState>((set, get) => ({
  restaurant: null,
  error: null,
  load: async (force = false) => {
    if (get().restaurant && !force) return;
    try {
      const restaurant = await api.get<Restaurant>('/restaurant');
      set({ restaurant, error: null });
      applyBranding(restaurant);
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
}));

const RADII = { none: '0px', sm: '6px', md: '10px', lg: '16px', full: '999px' } as const;

/** Admin-configured branding → CSS custom properties consumed by the design tokens. */
function applyBranding(r: Restaurant): void {
  const root = document.documentElement.style;
  if (r.branding.primary) root.setProperty('--brand', r.branding.primary);
  if (r.branding.secondary) root.setProperty('--brand-ink', r.branding.secondary);
  if (r.branding.radius) root.setProperty('--radius-brand', RADII[r.branding.radius]);
}

export function useCurrency(): string {
  return useRestaurant((s) => s.restaurant?.currency ?? 'USD');
}
