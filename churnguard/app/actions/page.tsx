import { ActionBoard } from '@/components/action-board';
import type { Metadata } from 'next';
import { Suspense } from 'react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Action board — ChurnGuard' };

export default function ActionsPage() {
  return (
    <Suspense>
      <ActionBoard />
    </Suspense>
  );
}
