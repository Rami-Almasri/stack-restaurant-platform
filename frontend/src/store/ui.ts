import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Locale } from '@/types/api';

type Theme = 'light' | 'dark' | 'system';
type Consent = 'unknown' | 'granted' | 'denied';

interface UiState {
  locale: Locale;
  theme: Theme;
  analyticsConsent: Consent;
  kitchenSound: boolean;
  /** Dine-in table picked up from a QR code (/t/:token). */
  table: { token: string; number: string } | null;
  cartOpen: boolean;
  setLocale: (l: Locale) => void;
  setTheme: (t: Theme) => void;
  setConsent: (c: Consent) => void;
  setKitchenSound: (on: boolean) => void;
  setTable: (t: UiState['table']) => void;
  setCartOpen: (open: boolean) => void;
}

const initialLocale = (): Locale => (navigator.language?.startsWith('ar') ? 'ar' : 'en');

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      locale: initialLocale(),
      theme: 'system',
      analyticsConsent: 'unknown',
      kitchenSound: true,
      table: null,
      cartOpen: false,
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => set({ theme }),
      setConsent: (analyticsConsent) => set({ analyticsConsent }),
      setKitchenSound: (kitchenSound) => set({ kitchenSound }),
      setTable: (table) => set({ table }),
      setCartOpen: (cartOpen) => set({ cartOpen }),
    }),
    { name: 'stack.ui', partialize: ({ cartOpen: _c, ...rest }) => rest },
  ),
);

/** Apply locale/direction/theme to <html>. Called from the app root. */
export function applyDocumentPreferences(locale: Locale, theme: Theme): void {
  const html = document.documentElement;
  html.lang = locale;
  html.dir = locale === 'ar' ? 'rtl' : 'ltr';
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  html.classList.toggle('dark', dark);
}
