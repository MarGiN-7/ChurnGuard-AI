import { Dashboard } from '@/components/dashboard';
import { Suspense } from 'react';

export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}
