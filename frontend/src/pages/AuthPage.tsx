import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Checkbox, Input } from '@/components/ui';
import { useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { useUi } from '@/store/ui';
import type { User } from '@/types/api';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

function landing(user: User, next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//')) return next;
  if (user.permissions.includes('dashboard.view')) return '/admin';
  if (user.permissions.includes('kitchen.view')) return '/kitchen';
  if (user.permissions.includes('delivery.view')) return '/driver';
  return '/account';
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const t = useT();
  useSeo();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { login, register } = useAuth();
  const locale = useUi((s) => s.locale);
  const [f, setF] = useState({ name: '', email: params.get('email') ?? '', phone: '', password: '', password_confirmation: '', marketing: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === 'login') {
        const u = await login(f.email, f.password);
        navigate(landing(u, params.get('next')), { replace: true });
      } else if (mode === 'register') {
        const u = await register({ name: f.name, email: f.email, phone: f.phone || null, password: f.password, password_confirmation: f.password_confirmation, locale, marketing_opt_in: f.marketing });
        navigate(landing(u, params.get('next')), { replace: true });
      } else if (mode === 'forgot') {
        const r = await api.postWithMessage('/auth/forgot-password', { email: f.email });
        toast.success(r.message ?? '');
      } else {
        const r = await api.postWithMessage('/auth/reset-password', { token: params.get('token'), email: f.email, password: f.password, password_confirmation: f.password_confirmation });
        toast.success(r.message ?? '');
        navigate('/login', { replace: true });
      }
    } catch (e2) {
      setErr(e2 as ApiError);
    } finally { setBusy(false); }
  };

  const title = { login: t('account.signIn'), register: t('account.signUp'), forgot: t('account.resetTitle'), reset: t('account.resetTitle') }[mode];
  const field = (k: string) => err?.field(k);

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="p-6 md:p-8">
        <h1 className="mb-6 text-3xl font-black">{title}</h1>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {mode === 'register' && <Input label={t('account.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoComplete="name" error={field('name')} />}
          <Input label={t('account.email')} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoComplete="email" error={field('email')} />
          {mode === 'register' && <Input label={`${t('account.phone')} (${t('common.optional')})`} type="tel" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />}
          {mode !== 'forgot' && <Input label={mode === 'reset' ? t('account.newPassword') : t('account.password')} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} error={field('password')} />}
          {(mode === 'register' || mode === 'reset') && <Input label={t('account.confirmPassword')} type="password" value={f.password_confirmation} onChange={(e) => setF({ ...f, password_confirmation: e.target.value })} required autoComplete="new-password" />}
          {mode === 'register' && <Checkbox checked={f.marketing} onChange={(v) => setF({ ...f, marketing: v })} label={t('account.marketing')} />}
          {err && !Object.keys(err.errors).length && <p className="text-sm text-danger" role="alert">{err.message}</p>}
          <Button type="submit" block size="lg" loading={busy}>{mode === 'forgot' ? t('account.sendLink') : title}</Button>
        </form>
        <div className="mt-6 space-y-2 text-center text-sm text-muted">
          {mode === 'login' && <><p><Link to="/forgot-password" className="font-semibold text-ink">{t('account.forgot')}</Link></p><p>{t('account.noAccount')} <Link to={`/register${params.get('next') ? `?next=${params.get('next')}` : ''}`} className="font-semibold text-brand">{t('account.signUp')}</Link></p></>}
          {mode === 'register' && <p>{t('account.haveAccount')} <Link to="/login" className="font-semibold text-brand">{t('account.signIn')}</Link></p>}
          {(mode === 'forgot' || mode === 'reset') && <p><Link to="/login" className="font-semibold text-ink">← {t('account.signIn')}</Link></p>}
        </div>
      </Card>
    </div>
  );
}
