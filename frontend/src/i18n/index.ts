import { useCallback } from 'react';
import { useUi } from '@/store/ui';
import type { Locale } from '@/types/api';
import { ar } from './ar';
import { en, type Dictionary } from './en';

const dictionaries: Record<Locale, Dictionary> = { en, ar };

type Path<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Path<T[K], `${P}${K}.`>;
}[keyof T & string];
export type TranslationKey = Path<Dictionary>;

function lookup(dict: Dictionary, key: string): string {
  const v = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
  return typeof v === 'string' ? v : key;
}

/** Translate by key with {placeholder} interpolation — never string concatenation. */
export function translate(locale: Locale, key: TranslationKey, vars?: Record<string, string | number>): string {
  let out = lookup(dictionaries[locale], key);
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}

export function useT() {
  const locale = useUi((s) => s.locale);
  return useCallback((key: TranslationKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}

export function useLocale(): { locale: Locale; dir: 'ltr' | 'rtl'; isRtl: boolean } {
  const locale = useUi((s) => s.locale);
  return { locale, dir: locale === 'ar' ? 'rtl' : 'ltr', isRtl: locale === 'ar' };
}
