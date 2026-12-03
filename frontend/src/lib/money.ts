/** Locale-aware money formatting. Amounts are integer minor units (cents). */
const cache = new Map<string, Intl.NumberFormat>();

export function formatMoney(minor: number, currency: string, locale: string = document.documentElement.lang || 'en'): string {
  const key = `${locale}|${currency}`;
  let fmt = cache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale === 'ar' ? 'ar' : 'en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
    cache.set(key, fmt);
  }
  return fmt.format(minor / 100);
}

/** "+$1.00" style delta, used for ingredient price badges. */
export function formatDelta(minor: number, currency: string): string {
  if (minor === 0) return '';
  return (minor > 0 ? '+' : '−') + formatMoney(Math.abs(minor), currency);
}

export function formatDateTime(iso: string, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }, timeZone?: string): string {
  const locale = document.documentElement.lang === 'ar' ? 'ar' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone?: string): string {
  return formatDateTime(iso, { hour: '2-digit', minute: '2-digit' }, timeZone);
}
