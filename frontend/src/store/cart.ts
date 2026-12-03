import { create } from 'zustand';
import { api, ApiError, session } from '@/lib/api';
import { track } from '@/lib/analytics';
import type { Cart, Configuration, OrderType } from '@/types/api';

interface QuoteContext { type?: OrderType; zone_id?: number | null; latitude?: number | null; longitude?: number | null; phone?: string }

interface CartState {
  cart: Cart | null;
  loading: boolean;
  /** Increments on every successful add → drives the cart badge bump animation. */
  bump: number;
  load: (ctx?: QuoteContext) => Promise<void>;
  add: (productId: number, configuration: Configuration, quantity: number, notes?: string | null) => Promise<Cart>;
  update: (itemId: number, patch: { quantity?: number; configuration?: Configuration; notes?: string | null; saved_for_later?: boolean }) => Promise<void>;
  remove: (itemId: number) => Promise<void>;
  duplicate: (itemId: number) => Promise<void>;
  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => Promise<void>;
  quote: (ctx: QuoteContext) => Promise<void>;
  reset: () => void;
}

/** Server-side cart: every response is re-priced by Laravel, so the UI never computes totals. */
export const useCart = create<CartState>((set, get) => {
  const accept = (cart: Cart) => {
    if (cart.token) session.setCartToken(cart.token);
    set({ cart });
    return cart;
  };

  return {
    cart: null,
    loading: false,
    bump: 0,
    load: async (ctx) => {
      set({ loading: true });
      try {
        accept(await api.get<Cart>('/cart', ctx as Record<string, string | number>));
      } catch (e) {
        if (!(e instanceof ApiError) || !e.isNetwork) throw e;
      } finally {
        set({ loading: false });
      }
    },
    add: async (productId, configuration, quantity, notes) => {
      const cart = accept(await api.post<Cart>('/cart/items', { product_id: productId, configuration, quantity, notes: notes || null }));
      set({ bump: get().bump + 1 });
      track('add_to_cart', { product_id: productId, quantity });
      return cart;
    },
    update: async (itemId, patch) => void accept(await api.patch<Cart>(`/cart/items/${itemId}`, patch)),
    remove: async (itemId) => void accept(await api.delete<Cart>(`/cart/items/${itemId}`)),
    duplicate: async (itemId) => {
      accept(await api.post<Cart>(`/cart/items/${itemId}/duplicate`));
      set({ bump: get().bump + 1 });
    },
    applyCoupon: async (code) => void accept(await api.post<Cart>('/cart/coupon', { code })),
    removeCoupon: async () => void accept(await api.delete<Cart>('/cart/coupon')),
    quote: async (ctx) => void accept(await api.post<Cart>('/cart/quote', ctx)),
    reset: () => {
      session.setCartToken(null);
      set({ cart: null });
    },
  };
});
