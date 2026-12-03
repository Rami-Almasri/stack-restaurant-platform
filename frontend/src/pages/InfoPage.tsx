import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useSeo } from '@/lib/seo';
import { useRestaurant } from '@/store/restaurant';
import { useUi } from '@/store/ui';

type Section = { h: string; p: string };
type Content = Record<string, { title: string; intro: string; sections: Section[] }>;

const en: Content = {
  about: { title: 'Our story', intro: 'STACK. started with a simple idea: the best burger is the one you build yourself.', sections: [
    { h: 'Built by you, cooked by us', p: 'Every item on our menu is a starting point. Choose your bun, protein, cheese, toppings and sauces, watch your creation stack up layer by layer, and our kitchen will cook it exactly as you designed it.' },
    { h: 'Ingredients we\'re proud of', p: 'Aged beef ground fresh every morning, free-range eggs, brioche baked daily and sauces made in-house. We list every ingredient, its calories and allergens so you always know what you\'re eating.' },
    { h: 'Fast, but never rushed', p: 'Orders go straight from your screen to our kitchen display. You can follow every step — confirmed, preparing, ready, on the way — live.' },
  ] },
  privacy: { title: 'Privacy policy', intro: 'We collect only what we need to take and deliver your order.', sections: [
    { h: 'What we collect', p: 'Your name, phone number, email and delivery address when you order; your order history and saved creations if you create an account. Card payments are processed by our payment provider — we never see or store full card details.' },
    { h: 'Analytics', p: 'With your consent we record anonymous usage events (for example which ingredients are added in the builder) to improve the menu. You can change your choice at any time by clearing site data.' },
    { h: 'Your rights', p: 'You can download a copy of your data or delete your account from Account → Privacy. Orders are kept anonymised for accounting purposes.' },
    { h: 'Contact', p: 'Questions about your data? Contact us using the details on our Contact page.' },
  ] },
  terms: { title: 'Terms of service', intro: 'By placing an order you agree to these terms.', sections: [
    { h: 'Orders and prices', p: 'Prices shown while building are estimates until checkout; the total confirmed at checkout is the amount charged. We may refuse or cancel an order if an ingredient becomes unavailable, in which case you will not be charged.' },
    { h: 'Accounts', p: 'Keep your password safe. You are responsible for orders placed with your account.' },
    { h: 'Promotions', p: 'Promo codes are subject to their own conditions (minimum spend, validity dates, usage limits) and cannot be exchanged for cash.' },
  ] },
  refunds: { title: 'Refund policy', intro: 'If something isn\'t right, we\'ll make it right.', sections: [
    { h: 'Wrong or missing items', p: 'Contact us within 24 hours with your order number. We will remake the item or refund it to your original payment method.' },
    { h: 'Cancellations', p: 'You can cancel free of charge while your order is still pending. Once the kitchen has confirmed it, please contact us.' },
    { h: 'Processing time', p: 'Card refunds usually appear within 5–10 business days depending on your bank.' },
  ] },
  delivery: { title: 'Delivery policy', intro: 'We deliver within our delivery zones during opening hours.', sections: [
    { h: 'Zones and fees', p: 'The delivery fee depends on your area and is shown before you pay. Some zones offer free delivery above a minimum order.' },
    { h: 'Timing', p: 'Most orders arrive within 30–45 minutes. You\'ll see a live estimate after ordering. Scheduled orders are delivered as close as possible to the chosen time.' },
    { h: 'Allergens', p: 'Our kitchen handles common allergens. While we list allergens for every ingredient, we can\'t guarantee any item is free from cross-contact.' },
  ] },
};

const ar: Content = {
  about: { title: 'قصتنا', intro: 'بدأت ستاك بفكرة بسيطة: أفضل برغر هو الذي تصنعه بنفسك.', sections: [
    { h: 'تصممه أنت ونطهوه نحن', p: 'كل صنف في قائمتنا نقطة انطلاق. اختر الخبز والبروتين والجبن والإضافات والصلصات، وشاهد إبداعك يتكدّس طبقة بطبقة، وسيطهوه مطبخنا تمامًا كما صممته.' },
    { h: 'مكونات نفخر بها', p: 'لحم بقري معتّق يُفرم طازجًا كل صباح، وبيض من مزارع حرة، وخبز بريوش يُخبز يوميًا، وصلصات نحضّرها بأنفسنا. نعرض كل مكوّن وسعراته ومسببات الحساسية فيه.' },
    { h: 'سريع دون استعجال', p: 'ينتقل طلبك مباشرة من شاشتك إلى شاشة المطبخ، ويمكنك متابعة كل خطوة مباشرة.' },
  ] },
  privacy: { title: 'سياسة الخصوصية', intro: 'نجمع فقط ما نحتاجه لاستلام طلبك وتوصيله.', sections: [
    { h: 'ما نجمعه', p: 'اسمك ورقم هاتفك وبريدك وعنوان التوصيل عند الطلب، وسجل طلباتك وإبداعاتك المحفوظة إن أنشأت حسابًا. تتم معالجة البطاقات لدى مزوّد الدفع ولا نخزن بيانات البطاقة.' },
    { h: 'التحليلات', p: 'بموافقتك نسجل أحداث استخدام مجهولة لتحسين القائمة، ويمكنك تغيير اختيارك في أي وقت.' },
    { h: 'حقوقك', p: 'يمكنك تنزيل نسخة من بياناتك أو حذف حسابك من الحساب ← الخصوصية.' },
    { h: 'التواصل', p: 'لأي استفسار عن بياناتك تواصل معنا عبر صفحة التواصل.' },
  ] },
  terms: { title: 'شروط الخدمة', intro: 'بتأكيد الطلب فإنك توافق على هذه الشروط.', sections: [
    { h: 'الطلبات والأسعار', p: 'الأسعار أثناء التخصيص تقديرية حتى إتمام الطلب، والمبلغ المؤكد عند الدفع هو المبلغ المستحق.' },
    { h: 'الحسابات', p: 'حافظ على سرية كلمة المرور، فأنت مسؤول عن الطلبات المنفذة بحسابك.' },
    { h: 'العروض', p: 'تخضع الرموز الترويجية لشروطها الخاصة ولا يمكن استبدالها نقدًا.' },
  ] },
  refunds: { title: 'سياسة الاسترداد', intro: 'إن لم يكن طلبك كما يجب، سنصلحه.', sections: [
    { h: 'أصناف خاطئة أو ناقصة', p: 'تواصل معنا خلال 24 ساعة مع رقم الطلب وسنعيد تحضير الصنف أو نسترد قيمته.' },
    { h: 'الإلغاء', p: 'يمكنك الإلغاء مجانًا ما دام الطلب قيد الانتظار.' },
    { h: 'مدة المعالجة', p: 'تظهر المبالغ المستردة للبطاقات عادة خلال 5–10 أيام عمل.' },
  ] },
  delivery: { title: 'سياسة التوصيل', intro: 'نوصل ضمن مناطق التوصيل خلال ساعات العمل.', sections: [
    { h: 'المناطق والرسوم', p: 'تعتمد رسوم التوصيل على منطقتك وتظهر قبل الدفع.' },
    { h: 'المدة', p: 'تصل معظم الطلبات خلال 30–45 دقيقة مع تقدير مباشر بعد الطلب.' },
    { h: 'مسببات الحساسية', p: 'لا يمكننا ضمان خلو أي صنف من التلامس مع مسببات الحساسية.' },
  ] },
};

export default function InfoPage({ page }: { page: string }) {
  const t = useT();
  const locale = useUi((s) => s.locale);
  const restaurant = useRestaurant((s) => s.restaurant);
  useSeo();
  const faq = useApi((s) => api.get<{ q: string; a: string }[]>('/content/faq', undefined, s), [locale], page === 'faq');

  if (page === 'faq') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 md:px-6">
        <h1 className="mb-6 text-4xl font-black">{t('footer.faq')}</h1>
        <div className="space-y-3">
          {(faq.data ?? []).map((f) => (
            <details key={f.q} className="group rounded-2xl border border-line bg-surface p-5 open:shadow-card">
              <summary className="cursor-pointer list-none text-lg font-bold marker:hidden">{f.q}</summary>
              <p className="mt-2 text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    );
  }

  const c = (locale === 'ar' ? ar : en)[page];
  if (!c) return null;
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 md:px-6">
      <h1 className="text-4xl font-black">{c.title}</h1>
      <p className="mt-3 text-lg text-muted">{page === 'about' && restaurant?.description ? restaurant.description : c.intro}</p>
      {c.sections.map((s) => (
        <section key={s.h} className="mt-8"><h2 className="text-xl font-bold">{s.h}</h2><p className="mt-2 leading-relaxed text-muted">{s.p}</p></section>
      ))}
    </article>
  );
}
