import { Link } from 'react-router';
import { Button, EmptyState } from '@/components/ui';
import { useT } from '@/i18n';

export default function NotFound() {
  const t = useT();
  return <div className="mx-auto max-w-lg px-4 py-16"><EmptyState icon="search" title={t('common.notFound')} action={<Link to="/"><Button>{t('common.goHome')}</Button></Link>} /></div>;
}
