import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { ErrorBoundary, Spinner, Toaster } from '@/components/ui';
import { StoreLayout } from '@/layouts/StoreLayout';
import { track } from '@/lib/analytics';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useRestaurant } from '@/store/restaurant';
import { applyDocumentPreferences, useUi } from '@/store/ui';

// Route-level code splitting: the storefront never downloads admin/kitchen code.
const Home = lazy(() => import('@/pages/Home'));
const Menu = lazy(() => import('@/pages/Menu'));
const ProductPage = lazy(() => import('@/pages/ProductPage'));
const BuilderPage = lazy(() => import('@/features/builder/BuilderPage'));
const SharedBuildPage = lazy(() => import('@/features/builder/SharedBuildPage'));
const CartPage = lazy(() => import('@/pages/CartPage'));
const Checkout = lazy(() => import('@/pages/Checkout'));
const OrderTracking = lazy(() => import('@/pages/OrderTracking'));
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const Account = lazy(() => import('@/pages/Account'));
const InfoPage = lazy(() => import('@/pages/InfoPage'));
const Contact = lazy(() => import('@/pages/Contact'));
const Offers = lazy(() => import('@/pages/Offers'));
const TableLanding = lazy(() => import('@/pages/TableLanding'));
const NotFound = lazy(() => import('@/pages/NotFound'));
const Kitchen = lazy(() => import('@/features/kitchen/KitchenPage'));
const Driver = lazy(() => import('@/features/kitchen/DriverPage'));
const AdminApp = lazy(() => import('@/features/admin/AdminApp'));

function Loading() {
  return <div className="grid min-h-[50vh] place-items-center text-brand"><Spinner size={28} /></div>;
}

function Boot({ children }: { children: ReactNode }) {
  const { locale, theme } = useUi();
  const initAuth = useAuth((s) => s.init);
  const user = useAuth((s) => s.user);
  const loadRestaurant = useRestaurant((s) => s.load);
  const loadCart = useCart((s) => s.load);
  const { pathname } = useLocation();

  useEffect(() => applyDocumentPreferences(locale, theme), [locale, theme]);
  useEffect(() => {
    void initAuth();
    void loadRestaurant();
  }, [initAuth, loadRestaurant]);
  // Reload the cart when the locale changes (names) or the user signs in (guest cart is claimed).
  useEffect(() => void loadCart().catch(() => undefined), [loadCart, locale, user?.id]);
  useEffect(() => {
    window.scrollTo(0, 0);
    track('page_view', { path: pathname });
  }, [pathname]);

  return <>{children}</>;
}

function RequireStaff({ permission, children }: { permission: string; children: ReactNode }) {
  const { user, ready, can } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!can(permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function RequireUser({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.VITE_DEMO === '1' ? '/demos/stack' : undefined}>
      <Boot>
        <ErrorBoundary>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route element={<StoreLayout><ErrorBoundary><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary></StoreLayout>}>
                <Route index element={<Home />} />
                <Route path="menu" element={<Menu />} />
                <Route path="menu/:category" element={<Menu />} />
                <Route path="menu/:category/:product" element={<ProductPage />} />
                <Route path="build/:slug" element={<BuilderPage />} />
                <Route path="b/:token" element={<SharedBuildPage />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="orders/:token" element={<OrderTracking />} />
                <Route path="login" element={<AuthPage mode="login" />} />
                <Route path="register" element={<AuthPage mode="register" />} />
                <Route path="forgot-password" element={<AuthPage mode="forgot" />} />
                <Route path="reset-password" element={<AuthPage mode="reset" />} />
                <Route path="account" element={<RequireUser><Account /></RequireUser>} />
                <Route path="account/:tab" element={<RequireUser><Account /></RequireUser>} />
                <Route path="offers" element={<Offers />} />
                <Route path="contact" element={<Contact />} />
                <Route path="t/:token" element={<TableLanding />} />
                {['about', 'faq', 'privacy', 'terms', 'refunds', 'delivery'].map((p) => <Route key={p} path={p} element={<InfoPage page={p} />} />)}
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="kitchen" element={<RequireStaff permission="kitchen.view"><Kitchen /></RequireStaff>} />
              <Route path="driver" element={<RequireStaff permission="delivery.view"><Driver /></RequireStaff>} />
              <Route path="admin/*" element={<RequireStaff permission="dashboard.view"><AdminApp /></RequireStaff>} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
        <Toaster />
      </Boot>
    </BrowserRouter>
  );
}
