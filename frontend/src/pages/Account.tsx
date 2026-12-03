import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ProductCard } from '@/components/food/ProductCard';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Icon, Input, Modal, Price, Select, Skeleton, Switch, Tabs } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import type { TranslationKey } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/money';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import type { Address, AppNotification, Order, ProductCard as Card_, SavedBuild, User } from '@/types/api';

const TABS = ['orders', 'creations', 'favorites', 'addresses', 'profile', 'notifications', 'privacy'] as const;
type Tab = (typeof TABS)[number];

export default function Account() {
  const t = useT();
  useSeo();
  const navigate = useNavigate();
  const { tab = 'orders' } = useParams();
  const { user, logout } = useAuth();
  if (!user) return null;
  const current = (TABS as readonly string[]).includes(tab) ? (tab as Tab) : 'orders';

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-muted">{t('account.title')}</p><h1 className="text-4xl font-black">{user.name}</h1></div>
        <Button variant="ghost" icon="logout" onClick={async () => { await logout(); navigate('/'); }}>{t('account.signOut')}</Button>
      </header>
      {!user.email_verified && <VerifyBanner />}
      <Tabs value={current} onChange={(v) => navigate(`/account/${v}`)} items={TABS.map((x) => ({ value: x, label: t(`account.${x}` as TranslationKey) }))} className="mb-6" />
      {current === 'orders' && <Orders />}
      {current === 'creations' && <Creations />}
      {current === 'favorites' && <Favorites />}
      {current === 'addresses' && <Addresses />}
      {current === 'profile' && <Profile user={user} />}
      {current === 'notifications' && <Notifications />}
      {current === 'privacy' && <Privacy />}
    </div>
  );
}

function VerifyBanner() {
  const t = useT();
  return (
    <Card className="mb-6 flex items-center justify-between gap-3 p-4">
      <p className="text-sm">{t('account.verifyEmail')}</p>
      <Button size="sm" variant="outline" onClick={() => api.post('/auth/email/verification-notification').then(() => toast.success('✓')).catch((e: ApiError) => toast.error(e.message))}>{t('account.resend')}</Button>
    </Card>
  );
}

function Orders() {
  const t = useT();
  const { data, loading } = useApi(() => api.page<Order[]>('/me/orders'), []);
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data?.data.length) return <EmptyState icon="bag" title={t('account.noOrders')} action={<Link to="/menu"><Button>{t('home.ctaMenu')}</Button></Link>} />;
  return (
    <ul className="space-y-3">
      {data.data.map((o) => (
        <li key={o.id}>
          <Link to={`/orders/${o.tracking_token}`} className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4 hover:border-brand">
            <div>
              <p className="font-bold">#{o.number} <Badge tone={['delivered'].includes(o.status) ? 'success' : ['cancelled', 'rejected'].includes(o.status) ? 'danger' : 'brand'}>{t(`order.statuses.${o.status}` as TranslationKey)}</Badge></p>
              <p className="text-sm text-muted">{formatDateTime(o.placed_at)} · {o.items?.map((i) => `${i.quantity}× ${i.product_name}`).join(', ')}</p>
            </div>
            <Price value={o.total} currency={o.currency} className="font-bold" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Creations() {
  const t = useT();
  const { data, loading, reload } = useApi((s) => api.get<SavedBuild[]>('/me/builds', undefined, s), []);
  const [del, setDel] = useState<SavedBuild | null>(null);
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data?.length) return <EmptyState icon="heart" title={t('account.noCreations')} action={<Link to="/build/classic-chicken"><Button icon="layers">{t('home.ctaBuild')}</Button></Link>} />;
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {data.map((b) => (
          <li key={b.id} className="rounded-2xl border border-line bg-surface p-4">
            <p className="font-bold">{b.name}</p>
            <p className="text-sm text-muted">{b.product.name}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to={`/b/${b.share_token}`}><Button size="sm" icon="edit">{t('common.edit')} / {t('order.reorder')}</Button></Link>
              <Button size="sm" variant="ghost" icon="share" onClick={() => navigator.clipboard.writeText(`${location.origin}/b/${b.share_token}`).then(() => toast.success(t('common.copied')))}>{t('builder.share')}</Button>
              <Button size="sm" variant="ghost" icon="trash" onClick={() => setDel(b)}>{t('common.delete')}</Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title={t('common.delete')} message={del?.name ?? ''} confirmLabel={t('common.delete')} danger
        onConfirm={() => del && api.delete(`/me/builds/${del.id}`).then(reload).catch((e: ApiError) => toast.error(e.message))} />
    </>
  );
}

function Favorites() {
  const t = useT();
  const { data, loading } = useApi((s) => api.get<Card_[]>('/me/favorites', undefined, s), []);
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data?.length) return <EmptyState icon="heart" title={t('account.noFavorites')} />;
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.map((p) => <ProductCard key={p.id} product={p} />)}</div>;
}

const emptyAddress = { label: 'home', recipient_name: '', phone: '', line1: '', building: '', floor: '', apartment: '', city: '', delivery_instructions: '' };

function Addresses() {
  const t = useT();
  const { data, reload } = useApi((s) => api.get<Address[]>('/me/addresses', undefined, s), []);
  const [editing, setEditing] = useState<Partial<Address> | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing?.id) await api.patch(`/me/addresses/${editing.id}`, editing);
      else await api.post('/me/addresses', editing);
      setEditing(null);
      void reload();
    } catch (e2) { setErr(e2 as ApiError); }
  };
  return (
    <div>
      {!data?.length ? <EmptyState icon="mapPin" title={t('account.noAddresses')} /> : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.map((a) => (
            <li key={a.id} className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-bold">{t(`account.${a.label}` as TranslationKey)} {a.is_default && <Badge tone="brand">{t('account.default')}</Badge>}</p>
              <p className="text-sm text-muted">{a.line1}{a.building ? `, ${a.building}` : ''}{a.floor ? `, ${a.floor}` : ''}<br />{a.city}</p>
              <div className="mt-2 flex gap-1">
                <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing(a)}>{t('common.edit')}</Button>
                {!a.is_default && <Button size="sm" variant="ghost" onClick={() => api.patch(`/me/addresses/${a.id}`, { is_default: true }).then(reload)}>{t('account.makeDefault')}</Button>}
                <Button size="sm" variant="ghost" icon="trash" onClick={() => api.delete(`/me/addresses/${a.id}`).then(reload)}>{t('common.delete')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button className="mt-4" icon="plus" onClick={() => setEditing({ ...emptyAddress } as Partial<Address>)}>{t('checkout.newAddress')}</Button>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={t('checkout.address')}>
        {editing && (
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <Select label="" value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value as Address['label'] })}>
              {(['home', 'work', 'other'] as const).map((l) => <option key={l} value={l}>{t(`account.${l}`)}</option>)}
            </Select>
            <Input label={t('checkout.name')} value={editing.recipient_name ?? ''} onChange={(e) => setEditing({ ...editing, recipient_name: e.target.value })} error={err?.field('recipient_name')} />
            <Input label={t('checkout.phone')} dir="ltr" value={editing.phone ?? ''} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} error={err?.field('phone')} />
            <Input label={t('checkout.line1')} value={editing.line1 ?? ''} onChange={(e) => setEditing({ ...editing, line1: e.target.value })} error={err?.field('line1')} />
            <Input label={t('checkout.building')} value={editing.building ?? ''} onChange={(e) => setEditing({ ...editing, building: e.target.value })} />
            <Input label={t('checkout.floor')} value={editing.floor ?? ''} onChange={(e) => setEditing({ ...editing, floor: e.target.value })} />
            <Input label={t('checkout.apartment')} value={editing.apartment ?? ''} onChange={(e) => setEditing({ ...editing, apartment: e.target.value })} />
            <Input label={t('checkout.city')} value={editing.city ?? ''} onChange={(e) => setEditing({ ...editing, city: e.target.value })} />
            <div className="sm:col-span-2"><Input label={t('checkout.instructions')} value={editing.delivery_instructions ?? ''} onChange={(e) => setEditing({ ...editing, delivery_instructions: e.target.value })} /></div>
            <div className="sm:col-span-2 flex justify-end"><Button type="submit">{t('common.save')}</Button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function Profile({ user }: { user: User }) {
  const t = useT();
  const setUser = useAuth((s) => s.setUser);
  const [f, setF] = useState({ name: user.name, phone: user.phone ?? '', marketing_opt_in: user.marketing_opt_in, notification_preferences: user.notification_preferences });
  const [pw, setPw] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { setUser(await api.patch<User>('/auth/me', f)); toast.success(t('common.save') + ' ✓'); } catch (e2) { setErr(e2 as ApiError); }
  };
  const changePw = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.put('/auth/password', pw); setPw({ current_password: '', password: '', password_confirmation: '' }); toast.success('✓'); } catch (e2) { setErr(e2 as ApiError); }
  };
  const pref = (k: keyof User['notification_preferences'], v: boolean) => setF({ ...f, notification_preferences: { ...f.notification_preferences, [k]: v } });
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card className="p-5">
        <form onSubmit={save} className="space-y-4">
          <Input label={t('account.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={err?.field('name')} />
          <Input label={t('account.email')} value={user.email} disabled />
          <Input label={t('account.phone')} dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-bold">{t('account.prefs')}</legend>
            <Switch checked={f.notification_preferences.email} onChange={(v) => pref('email', v)} label={t('account.prefEmail')} />
            <Switch checked={f.notification_preferences.push} onChange={(v) => pref('push', v)} label={t('account.prefPush')} />
            <Switch checked={f.notification_preferences.whatsapp} onChange={(v) => pref('whatsapp', v)} label={t('account.prefWhatsapp')} />
            <Switch checked={f.marketing_opt_in} onChange={(v) => setF({ ...f, marketing_opt_in: v })} label={t('account.marketing')} />
          </fieldset>
          <Button type="submit">{t('common.save')}</Button>
        </form>
      </Card>
      <Card className="p-5">
        <form onSubmit={changePw} className="space-y-4">
          <Input label={t('account.password')} type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} error={err?.field('current_password')} />
          <Input label={t('account.newPassword')} type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} error={err?.field('password')} />
          <Input label={t('account.confirmPassword')} type="password" autoComplete="new-password" value={pw.password_confirmation} onChange={(e) => setPw({ ...pw, password_confirmation: e.target.value })} />
          <Button type="submit" variant="outline">{t('common.save')}</Button>
        </form>
      </Card>
    </div>
  );
}

function Notifications() {
  const t = useT();
  const { data, reload } = useApi((s) => api.get<{ unread: number; items: AppNotification[] }>('/me/notifications', undefined, s), []);
  if (!data?.items.length) return <EmptyState icon="bell" title={t('account.notifications')} />;
  return (
    <div>
      {data.unread > 0 && <Button size="sm" variant="ghost" onClick={() => api.post('/me/notifications/read').then(reload)}>✓ {t('common.all')}</Button>}
      <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
        {data.items.map((n) => (
          <li key={n.id} className="flex items-center gap-3 p-4">
            <Icon name="bell" className={n.read ? 'text-muted' : 'text-brand'} />
            <div className="flex-1">
              <p className={n.read ? '' : 'font-bold'}>{String(n.data.title ?? '')}</p>
              <p className="text-xs text-muted">{formatDateTime(n.created_at)}</p>
            </div>
            {typeof n.data.tracking_token === 'string' && <Link to={`/orders/${n.data.tracking_token}`} className="text-sm font-semibold text-brand">{t('order.track')}</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Privacy() {
  const t = useT();
  const navigate = useNavigate();
  const logout = useAuth((s) => s.logout);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const del = async () => {
    try {
      await api.delete('/me/privacy/account', { password });
      await logout().catch(() => undefined);
      navigate('/');
    } catch (e) { setErr((e as ApiError).field('password') ?? (e as ApiError).message); }
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="p-5">
        <h2 className="font-bold">{t('account.exportData')}</h2>
        <p className="mt-1 text-sm text-muted">JSON · email</p>
        <Button className="mt-4" variant="outline" icon="download" onClick={() => api.postWithMessage('/me/privacy/export').then((r) => toast.success(r.message ?? '')).catch((e: ApiError) => toast.error(e.message))}>{t('account.exportData')}</Button>
      </Card>
      <Card className="p-5">
        <h2 className="font-bold text-danger">{t('account.deleteAccount')}</h2>
        <p className="mt-1 text-sm text-muted">{t('account.deleteConfirm')}</p>
        <Button className="mt-4" variant="danger" onClick={() => setOpen(true)}>{t('account.deleteAccount')}</Button>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={t('account.deleteAccount')} size="sm" footer={<Button variant="danger" onClick={del} disabled={!password}>{t('common.delete')}</Button>}>
        <p className="mb-3 text-sm text-muted">{t('account.deleteConfirm')}</p>
        <Input type="password" label={t('account.password')} value={password} onChange={(e) => setPassword(e.target.value)} error={err ?? undefined} autoComplete="current-password" />
      </Modal>
    </div>
  );
}
