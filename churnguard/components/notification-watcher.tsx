'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { useToast } from '@/components/toast';
import { formatRelative } from '@/lib/format';
import { fetchJson } from '@/lib/labels';
import type { NotificationRow } from '@/lib/workflow';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

const SEEN_KEY = 'churnguard:dismissed-notifications';
const PROPOSALS_TOAST_KEY = 'churnguard:proposals-toast-shown';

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
 * Also announces pending agent proposals once per browser session, on the first page load.
 */
export function NotificationWatcher() {
  const toast = useToast();
  const router = useRouter();
  const { openAgent } = useAgent();
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => fetchJson<NotificationRow[]>('/api/notifications'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const proposals = useQuery({
    queryKey: ['proposals', 'count'],
    queryFn: () => fetchJson<{ pending: number }>('/api/proposals?countOnly=1'),
  });

  const announced = useRef(false);
  useEffect(() => {
    const pending = proposals.data?.pending ?? 0;
    if (announced.current || !proposals.data) return;
    announced.current = true;
    const onSuggestedTab = new URLSearchParams(window.location.search).get('tab') === 'suggested';
    if (!pending || onSuggestedTab || sessionStorage.getItem(PROPOSALS_TOAST_KEY)) return;
    sessionStorage.setItem(PROPOSALS_TOAST_KEY, '1');
    toast({
      id: 'proposals:pending',
      tone: 'info',
      title: `${pending.toLocaleString('en-US')} agent suggestion${pending === 1 ? '' : 's'} awaiting review`,
      description: 'ChurnGuard staged retention actions. Nothing is flagged until you approve.',
      duration: 12_000,
      action: {
        label: 'Review suggestions',
        icon: <ArrowRight className="size-3.5" aria-hidden />,
        onClick: () => router.push('/actions?tab=suggested'),
      },
    });
  }, [proposals.data, router, toast]);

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
        action: {
          label: 'Ask ChurnGuard',
          icon: <AgentIcon className="size-3.5" />,
          onClick: () =>
            openAgent(
              `This alert just fired: "${n.MESSAGE}". Which open escalations are behind it, and what should the team do first?`,
            ),
        },
        onDismiss: () => {
          const s = dismissed();
          s.add(n.NOTIFICATION_ID);
          sessionStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-100)));
        },
      });
    }
  }, [data, toast, openAgent]);

  return null;
}
