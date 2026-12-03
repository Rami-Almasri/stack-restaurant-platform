import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router';
import { cn, ErrorBoundary, Icon, IconButton, Spinner, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/money';
import { useAuth } from '@/store/auth';
import { useRestaurant } from '@/store/restaurant';
import type { AppNotification } from '@/types/api';

const Dashboard = lazy(() => import('./Dashboard'));
const Orders = lazy(() => import('./Orders'));
const OrderDetail = lazy(() => import('./OrderDetail'));
const Products = lazy(() => import('./Products'));
const ProductEditor = lazy(() => import('./ProductEditor'));
const Ingredients = lazy(() => import('./Ingredients'));
const Categories = lazy(() => import('./Categories'));
const Coupons = lazy(() => import('./Coupons'));
const People = lazy(() => import('./People'));
const Settings = lazy(() => import('./Settings'));

const NAV: { to: string; label: string; icon: IconName; perm: string }[] = [
  { to: '/admin', label: 'Dashboard', icon: 'chart', perm: 'dashboard.view' },
  { to: '/admin/orders', label: 'Orders', icon: 'list', perm: 'orders.view' },
  { to: '/kitchen', label: 'Kitchen', icon: 'chef', perm: 'kitchen.view' },
  { to: '/admin/products', label: 'Products', icon: 'layers', perm: 'catalog.view' },
  { to: '/admin/ingredients', label: 'Ingredients & stock', icon: 'box', perm: 'inventory.view' },
  { to: '/admin/categories', label: 'Categories', icon: 'menu', perm: 'catalog.view' },
  { to: '/admin/coupons', label: 'Coupons', icon: 'tag', perm: 'coupons.manage' },
  { to: '/admin/people/customers', label: 'Customers', icon: 'users', perm: 'customers.view' },
  { to: '/admin/people/staff', label: 'Staff', icon: 'user', perm: 'staff.manage' },
  { to: '/admin/people/messages', label: 'Support inbox', icon: 'bell', perm: 'customers.view' },
  { to: '/admin/people/audit', label: 'Audit log', icon: 'eye', perm: 'audit.view' },
  { to: '/admin/settings', label: 'Settings', icon: 'settings', perm: 'settings.manage' },
];

export default function AdminApp() {
  const { user, can, logout } = useAuth();
  const restaurant = useRestaurant((s) => s.restaurant);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[250px_1fr]">
      <aside className={cn('fixed inset-y-0 start-0 z-40 w-64 border-e border-line bg-surface p-4 transition-transform lg:static lg:w-auto lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full')}>
        <Link to="/" className="mb-6 flex items-center gap-2 text-lg font-black"><span className="grid size-8 place-items-center rounded-lg bg-ink text-bg"><Icon name="layers" size={18} /></span>{restaurant?.name ?? 'STACK.'}</Link>
        <nav className="space-y-0.5" aria-label="Admin">
          {NAV.filter((n) => can(n.perm)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/admin'} onClick={() => setOpen(false)}
              className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold', isActive ? 'bg-ink text-bg' : 'text-muted hover:bg-surface-2 hover:text-ink')}>
              <Icon name={n.icon} size={18} />{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="absolute inset-x-4 bottom-4 rounded-xl bg-surface-2 p-3 text-sm">
          <p className="font-semibold">{user?.name}</p><p className="text-xs capitalize text-muted">{user?.role}</p>
          <button className="mt-2 text-xs font-semibold text-muted hover:text-danger" onClick={async () => { await logout(); navigate('/'); }}>Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-4 backdrop-blur">
          <IconButton icon="menu" label="Menu" className="lg:hidden" onClick={() => setOpen(true)} />
          <span className={cn('ms-1 text-xs font-semibold', restaurant?.accepting_orders ? 'text-success' : 'text-danger')}>● {restaurant?.accepting_orders ? 'Accepting orders' : 'Paused'}</span>
          <div className="ms-auto"><Bell /></div>
        </header>
        <main className="p-4 md:p-6">
          <ErrorBoundary>
            <Suspense fallback={<div className="grid h-64 place-items-center text-brand"><Spinner size={28} /></div>}>
              <Routes>
                <Route index element={<Dashboard />} />
                <Route path="orders" element={<Orders />} />
                <Route path="orders/:id" element={<OrderDetail />} />
                <Route path="products" element={<Products />} />
                <Route path="products/:id" element={<ProductEditor />} />
                <Route path="ingredients" element={<Ingredients />} />
                <Route path="categories" element={<Categories />} />
                <Route path="coupons" element={<Coupons />} />
                <Route path="people/:section" element={<People />} />
                <Route path="settings" element={<Settings />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

function Bell() {
  const [data, setData] = useState<{ unread: number; items: AppNotification[] } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const load = () => api.get<{ unread: number; items: AppNotification[] }>('/admin/notifications').then(setData).catch(() => undefined);
    void load();
    const id = window.setInterval(load, 30000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="relative">
      <button aria-label={`Notifications (${data?.unread ?? 0})`} onClick={() => { setOpen(!open); if (data?.unread) void api.post('/admin/notifications/read').then(() => setData({ ...data, unread: 0 })); }} className="relative grid size-10 place-items-center rounded-full hover:bg-surface-2">
        <Icon name="bell" />
        {!!data?.unread && <span className="absolute end-1 top-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute end-0 top-12 z-30 max-h-96 w-80 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-float">
          {!data?.items.length && <p className="p-4 text-center text-sm text-muted">No notifications</p>}
          {data?.items.map((n) => (
            <Link key={n.id} to={n.data.order_id ? `/admin/orders/${n.data.order_id}` : n.data.ingredient_id ? '/admin/ingredients' : '/admin'} onClick={() => setOpen(false)} className="block rounded-xl p-3 text-sm hover:bg-surface-2">
              <p className={n.read ? '' : 'font-bold'}>{String(n.data.title ?? '')}</p><p className="text-xs text-muted">{formatDateTime(n.created_at)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
