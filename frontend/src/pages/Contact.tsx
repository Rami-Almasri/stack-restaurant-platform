import { useState, type FormEvent } from 'react';
import { Button, Card, Icon, Input, Select, Textarea } from '@/components/ui';
import { useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { useAuth } from '@/store/auth';
import { useRestaurant } from '@/store/restaurant';
import { toast } from '@/store/toast';

export default function Contact() {
  const t = useT();
  useSeo();
  const user = useAuth((s) => s.user);
  const r = useRestaurant((s) => s.restaurant);
  const [f, setF] = useState({ topic: 'order', name: user?.name ?? '', email: user?.email ?? '', order_number: '', message: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await api.postWithMessage('/contact', f);
      toast.success(res.message ?? '✓');
      setF({ ...f, message: '', order_number: '' });
    } catch (e2) { setErr(e2 as ApiError); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_320px] md:px-6">
      <Card className="p-6">
        <h1 className="mb-6 text-4xl font-black">{t('nav.contact')}</h1>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Select label={t('common.notes')} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>
            <option value="order">Order issue</option><option value="payment">Payment issue</option><option value="delivery">Delivery issue</option><option value="feedback">Feedback</option><option value="other">Other</option>
          </Select>
          <Input label="#" value={f.order_number} onChange={(e) => setF({ ...f, order_number: e.target.value })} placeholder="1042" />
          <Input label={t('checkout.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={err?.field('name')} />
          <Input label={t('checkout.email')} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} error={err?.field('email')} />
          <div className="sm:col-span-2"><Textarea label={t('common.notes')} rows={5} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} error={err?.field('message')} /></div>
          <div className="sm:col-span-2"><Button type="submit" loading={busy}>{t('common.confirm')}</Button></div>
        </form>
      </Card>
      <aside className="space-y-3 text-sm">
        {r?.contact.phone && <p className="flex items-center gap-2"><Icon name="bell" /><a href={`tel:${r.contact.phone}`} dir="ltr">{r.contact.phone}</a></p>}
        {r?.contact.email && <p className="flex items-center gap-2"><Icon name="info" /><a href={`mailto:${r.contact.email}`}>{r.contact.email}</a></p>}
        {r?.contact.address && <p className="flex items-center gap-2"><Icon name="mapPin" />{r.contact.address}, {r.contact.city}</p>}
      </aside>
    </div>
  );
}
