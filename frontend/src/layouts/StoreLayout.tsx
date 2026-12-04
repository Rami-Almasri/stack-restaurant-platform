import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { page, springs } from '@/animations/presets';
import { Button, cn, Drawer, Icon, IconButton } from '@/components/ui';
import { CartContents } from '@/features/cart/CartContents';
import { useT } from '@/i18n';
import { formatTime } from '@/lib/money';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useRestaurant } from '@/store/restaurant';
import { useUi } from '@/store/ui';
import { SearchOverlay } from './SearchOverlay';

export function StoreLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const location = useLocation();
  const reduce = useReducedMotion();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-bg">{t('nav.skip')}</a>
      <Header />
      <StatusBanner />
      <main id="main" className="flex-1">
        <motion.div key={location.pathname} {...(reduce ? {} : page)}>{children}</motion.div>
      </main>
      <Footer />
      <CartDrawer />
      <ConsentBanner />
    </div>
  );
}

function Header() {
  const t = useT();
  const navigate = useNavigate();
  const restaurant = useRestaurant((s) => s.restaurant);
  const user = useAuth((s) => s.user);
  const { locale, setLocale, theme, setTheme, setCartOpen } = useUi();
  const count = useCart((s) => s.cart?.item_count ?? 0);
  const bump = useCart((s) => s.bump);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dark = document.documentElement.classList.contains('dark');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const links = [
    { to: '/menu', label: t('nav.menu') },
    { to: '/build/classic-chicken', label: t('nav.build') },
    { to: '/offers', label: t('nav.offers') },
    { to: '/about', label: t('nav.about') },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur-md no-print">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 md:px-6">
        <IconButton icon="menu" label="Menu" className="md:hidden" onClick={() => setMenuOpen(true)} />
        <Link to="/" className="flex items-center gap-2 text-xl font-black tracking-tight" aria-label={restaurant?.name ?? 'STACK.'}>
          <span className="grid size-8 place-items-center rounded-lg bg-ink text-bg"><Icon name="layers" size={18} /></span>
          <span>{restaurant?.name ?? 'STACK.'}</span>
        </Link>
        <nav className="ms-6 hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => cn('rounded-full px-3.5 py-2 text-sm font-semibold transition', isActive ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}>{l.label}</NavLink>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-1">
          <IconButton icon="search" label={t('nav.search')} onClick={() => setSearchOpen(true)} />
          <button onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')} className="hidden h-10 rounded-full px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink sm:block" lang={locale === 'en' ? 'ar' : 'en'}>{t('nav.language')}</button>
          <IconButton icon={dark ? 'sun' : 'moon'} label={t('nav.theme')} className="hidden sm:inline-flex" onClick={() => setTheme(theme === 'dark' || (theme === 'system' && dark) ? 'light' : 'dark')} />
          <IconButton icon="user" label={user ? t('nav.account') : t('nav.signIn')} onClick={() => navigate(user ? (user.is_staff ? (user.permissions.includes('dashboard.view') ? '/admin' : user.permissions.includes('kitchen.view') ? '/kitchen' : '/driver') : '/account') : '/login')} />
          <button id="cart-button" onClick={() => setCartOpen(true)} aria-label={`${t('nav.cart')} (${count})`} className="relative inline-flex h-10 items-center gap-2 rounded-full bg-ink ps-3 pe-3.5 text-sm font-semibold text-bg">
            <Icon name="cart" size={18} />
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={`${count}-${bump}`} initial={{ y: -12, scale: 1.4, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={springs.bouncy} className="tabular">{count}</motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={restaurant?.name ?? 'STACK.'} side="bottom">
        <nav className="flex flex-col gap-1 pb-2">
          {[...links, { to: '/contact', label: t('nav.contact') }, { to: user ? '/account' : '/login', label: user ? t('nav.account') : t('nav.signIn') }].map((l) => (
            <Link key={l.to} to={l.to} onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-3 text-lg font-semibold hover:bg-surface-2">{l.label}</Link>
          ))}
          <div className="mt-2 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}>{t('nav.language')}</Button>
            <Button variant="outline" size="sm" icon={dark ? 'sun' : 'moon'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{t('nav.theme')}</Button>
          </div>
        </nav>
      </Drawer>
    </header>
  );
}

function StatusBanner() {
  const t = useT();
  const r = useRestaurant((s) => s.restaurant);
  const table = useUi((s) => s.table);
  if (!r) return null;
  if (import.meta.env.VITE_DEMO === '1') {
    return <div className="bg-ink px-4 py-2 text-center text-xs font-semibold text-bg sm:text-sm">Live demo · runs entirely in your browser. Accounts, kitchen display &amp; admin run on the Laravel API in the full app.</div>;
  }
  if (table) {
    return <div className="bg-ink py-2 text-center text-sm font-semibold text-bg">{t('checkout.table', { n: table.number })} · {t('checkout.dine_in')}</div>;
  }
  if (!r.accepting_orders) return <div className="bg-danger py-2 text-center text-sm font-semibold text-white">{t('status.notAccepting')}</div>;
  if (!r.is_open) {
    return (
      <div className="bg-surface-2 py-2 text-center text-sm">
        <strong>{t('status.closed')}</strong>
        {r.next_opening && <> · {t('status.opensAt', { time: formatTime(r.next_opening, r.timezone) })}</>}
      </div>
    );
  }
  return null;
}

function CartDrawer() {
  const t = useT();
  const { cartOpen, setCartOpen } = useUi();
  const location = useLocation();
  useEffect(() => setCartOpen(false), [location.pathname, setCartOpen]);
  return (
    <Drawer open={cartOpen} onClose={() => setCartOpen(false)} title={t('cart.title')}>
      <CartContents compact onNavigate={() => setCartOpen(false)} />
    </Drawer>
  );
}

function ConsentBanner() {
  const t = useT();
  const { analyticsConsent, setConsent } = useUi();
  return (
    <AnimatePresence>
      {analyticsConsent === 'unknown' && import.meta.env.VITE_DEMO !== '1' && (
        <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={springs.soft}
          className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl rounded-2xl border border-line bg-surface p-4 shadow-float no-print" role="region" aria-label={t('consent.title')}>
          <p className="text-sm text-muted">{t('consent.text')} <Link to="/privacy" className="font-semibold text-ink underline">{t('footer.privacy')}</Link></p>
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConsent('denied')}>{t('consent.decline')}</Button>
            <Button size="sm" onClick={() => setConsent('granted')}>{t('consent.accept')}</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Footer() {
  const t = useT();
  const r = useRestaurant((s) => s.restaurant);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const locale = useUi((s) => s.locale);
  const dayName = (d: number) => new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2024, 0, 7 + d)) || days[d];
  return (
    <footer className="mt-20 border-t border-line bg-surface no-print">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-4 md:px-6">
        <div>
          <div className="text-2xl font-black">{r?.name ?? 'STACK.'}</div>
          <p className="mt-2 text-muted">{r?.tagline ?? t('brand.tagline')}</p>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">{t('home.hoursTitle')}</h3>
          <ul className="space-y-1 text-sm">
            {r?.opening_hours.map((h) => (
              <li key={h.day_of_week} className="flex justify-between gap-4"><span>{dayName(h.day_of_week)}</span><span className="tabular text-muted">{h.is_closed ? t('status.closed') : `${h.opens_at?.slice(0, 5)}–${h.closes_at?.slice(0, 5)}`}</span></li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">{t('home.findUs')}</h3>
          <address className="space-y-1 text-sm not-italic">
            <p>{r?.contact.address}</p><p>{r?.contact.city}</p>
            {r?.contact.phone && <p><a href={`tel:${r.contact.phone}`} className="hover:text-brand" dir="ltr">{r.contact.phone}</a></p>}
            {r?.contact.email && <p><a href={`mailto:${r.contact.email}`} className="hover:text-brand">{r.contact.email}</a></p>}
          </address>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">{t('footer.help')}</h3>
          <ul className="space-y-1 text-sm">
            {[['/faq', t('footer.faq')], ['/contact', t('nav.contact')], ['/delivery', t('footer.deliveryPolicy')], ['/refunds', t('footer.refunds')], ['/privacy', t('footer.privacy')], ['/terms', t('footer.terms')]].map(([to, label]) => (
              <li key={to}><Link to={to} className="text-muted hover:text-ink">{label}</Link></li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-4 text-center text-xs text-muted">© {new Date().getFullYear()} {r?.name ?? 'STACK.'} {t('footer.rights')}</div>
    </footer>
  );
}
