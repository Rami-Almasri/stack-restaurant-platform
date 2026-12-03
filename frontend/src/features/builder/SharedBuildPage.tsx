import { useParams } from 'react-router';
import { ErrorState, Skeleton } from '@/components/ui';
import { useApi } from '@/hooks/useApi';
import { api } from '@/lib/api';
import type { SavedBuild } from '@/types/api';
import BuilderPage from './BuilderPage';

/** /b/:token — opens someone's shared creation in the builder, ready to "try this" or tweak. */
export default function SharedBuildPage() {
  const { token } = useParams();
  const { data, error, reload } = useApi((s) => api.get<SavedBuild>(`/builds/${token}`, undefined, s), [token]);
  if (error) return <div className="mx-auto max-w-xl p-6"><ErrorState message={error.message} onRetry={reload} /></div>;
  if (!data) return <div className="mx-auto max-w-7xl p-6"><Skeleton className="h-96" /></div>;
  return <BuilderPage initial={{ slug: data.product.slug, configuration: data.configuration }} sharedBy={data.author} />;
}
