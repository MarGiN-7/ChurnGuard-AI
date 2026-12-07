'use client';

import { useToast } from '@/components/toast';
import { formatRelative } from '@/lib/format';
import { fetchJson } from '@/lib/labels';
import type { NotificationRow } from '@/lib/workflow';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

const SEEN_KEY = 'churnguard:dismissed-notifications';

function dismissed(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

/**
 * Polls NOTIFICATIONS (written by ESCALATION_ALERT) and shows each new row once as a global toast.
 * Dismissing is per browser session: it doesn't set ACKNOWLEDGED, which the alert uses to avoid
 * re-notifying, so one viewer closing a toast doesn't silence the alert for the whole team.
 */
export function NotificationWatcher() {
  const toast = useToast();
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => fetchJson<NotificationRow[]>('/api/notifications'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!data) return;
    const seen = dismissed();
    for (const n of data) {
      if (seen.has(n.NOTIFICATION_ID)) continue;
      toast({
        id: `notif:${n.NOTIFICATION_ID}`,
        tone: n.SEVERITY === 'critical' ? 'critical' : 'info',
        title: n.SEVERITY === 'critical' ? 'Escalation alert' : 'Retention alert',
        description: `${n.MESSAGE} · ${formatRelative(n.CREATED_AT)}`,
        duration: 0,
        onDismiss: () => {
          const s = dismissed();
          s.add(n.NOTIFICATION_ID);
          sessionStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-100)));
        },
      });
    }
  }, [data, toast]);

  return null;
}
