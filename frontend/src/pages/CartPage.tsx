import { CartContents } from '@/features/cart/CartContents';
import { useT } from '@/i18n';
import { useSeo } from '@/lib/seo';

export default function CartPage() {
  const t = useT();
  useSeo();
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-6">
      <h1 className="mb-4 text-4xl font-black">{t('cart.title')}</h1>
      <CartContents />
    </div>
  );
}
