'use client';

import { cn } from '@/lib/utils';
import { AlertOctagon, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type React from 'react';

export type ToastTone = 'success' | 'error' | 'info' | 'critical';

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Milliseconds before auto-dismiss; 0 keeps it until closed. */
  duration?: number;
  /** De-duplicates: a toast with an id already on screen is not shown twice. */
  id?: string;
  onDismiss?: () => void;
  /** Optional call to action inside the toast; clicking it also dismisses the toast. */
  action?: { label: string; onClick: () => void; icon?: React.ReactNode };
}

interface Toast extends Required<Pick<ToastInput, 'title' | 'tone' | 'duration'>> {
  key: string;
  description?: string;
  onDismiss?: () => void;
  action?: ToastInput['action'];
}

const ToastContext = createContext<(t: ToastInput) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

const ICON: Record<ToastTone, React.ComponentType<{ className?: string }>> = {
  success: CheckCircle2,
  error: AlertOctagon,
  info: Info,
  critical: AlertOctagon,
};

const TONE: Record<ToastTone, string> = {
  success: 'border-l-risk-low',
  error: 'border-l-destructive',
  info: 'border-l-primary',
  critical: 'border-l-risk-high bg-hero text-hero-foreground',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((key: string) => {
    setToasts((all) => {
      all.find((t) => t.key === key)?.onDismiss?.();
      return all.filter((t) => t.key !== key);
    });
  }, []);

  const push = useCallback(
    (input: ToastInput) => {
      const key = input.id ?? `t${++counter.current}`;
      const tone = input.tone ?? 'info';
      const duration = input.duration ?? (tone === 'critical' ? 0 : 6000);
      setToasts((all) =>
        all.some((t) => t.key === key)
          ? all
          : [...all.slice(-3), { key, title: input.title, description: input.description, tone, duration, onDismiss: input.onDismiss, action: input.action }],
      );
      if (duration > 0) setTimeout(() => dismiss(key), duration);
    },
    [dismiss],
  );

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ol
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-0 bottom-0 z-[60] flex w-full max-w-sm flex-col gap-2 p-4"
      >
        {toasts.map((t) => {
          const Icon = ICON[t.tone];
          return (
            <li
              key={t.key}
              role={t.tone === 'critical' || t.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-xl border border-l-4 bg-card p-4 text-card-foreground shadow-lg',
                'animate-in fade-in slide-in-from-bottom-2',
                TONE[t.tone],
              )}
            >
              <Icon
                className={cn(
                  'mt-0.5 size-4 shrink-0',
                  t.tone === 'success' && 'text-risk-low-ink',
                  t.tone === 'error' && 'text-destructive',
                  t.tone === 'info' && 'text-primary',
                  t.tone === 'critical' && 'text-[#ff9aa9]',
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.description && (
                  <p className={cn('mt-0.5 text-[13px] break-words', t.tone === 'critical' ? 'text-hero-muted' : 'text-muted-foreground')}>
                    {t.description}
                  </p>
                )}
                {t.action && (
                  <button
                    type="button"
                    onClick={() => {
                      t.action?.onClick();
                      dismiss(t.key);
                    }}
                    className={cn(
                      'mt-2 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                      t.tone === 'critical' ? 'bg-white/10 text-hero-foreground hover:bg-white/20' : 'bg-primary/10 text-primary hover:bg-primary/15',
                    )}
                  >
                    {t.action.icon}
                    {t.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.key)}
                aria-label="Dismiss notification"
                title="Dismiss"
                className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
    </ToastContext.Provider>
  );
}
