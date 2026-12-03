import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ErrorState, Spinner } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { toast } from '@/store/toast';
import { useUi } from '@/store/ui';

/** QR code target: /t/{token} → remembers the table for dine-in, then opens the menu. */
export default function TableLanding() {
  const { token } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const setTable = useUi((s) => s.setTable);
  const { data, error } = useApi((s) => api.get<{ token: string; number: string; dine_in_enabled: boolean }>(`/tables/${token}`, undefined, s), [token]);
  useEffect(() => {
    if (!data) return;
    if (data.dine_in_enabled) {
      setTable({ token: data.token, number: data.number });
      toast.success(t('checkout.table', { n: data.number }));
    }
    navigate('/menu', { replace: true });
  }, [data, navigate, setTable, t]);
  if (error) return <div className="mx-auto max-w-md p-6"><ErrorState message={error.message} /></div>;
  return <div className="grid min-h-[50vh] place-items-center text-brand"><Spinner size={28} /></div>;
}
