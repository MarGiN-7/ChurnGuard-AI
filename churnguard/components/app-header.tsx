'use client';

import { AgentIcon } from '@/components/agent/agent-icon';
import { useAgent } from '@/components/agent/agent-provider';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { ClipboardList, LayoutDashboard } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const NAV = [
  { href: '/', label: 'Risk dashboard', icon: LayoutDashboard },
  { href: '/actions', label: 'Action board', icon: ClipboardList },
];

export function AppHeader() {
  const pathname = usePathname();
  const { openAgent } = useAgent();
  // Show the platform's shortcut (⌘K on macOS, Ctrl+K elsewhere); both work everywhere.
  const [mod, setMod] = useState('Ctrl');
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setMod('⌘');
  }, []);
  return (
    <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 pt-6 sm:px-6 lg:px-10 lg:pt-10">
      <div className="flex min-w-0 items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="size-9 shrink-0" />
        <div className="min-w-0">
          <p className="font-display text-2xl leading-tight font-semibold tracking-tight">ChurnGuard</p>
          <p className="truncate text-sm text-muted-foreground">Churn risk across 2002 customer activity · TPC-DS sample</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <nav aria-label="Main" className="flex gap-1 rounded-lg bg-secondary p-1">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="hidden sm:inline">{label}</span>
                <span className="sr-only sm:hidden">{label}</span>
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => openAgent()}
          aria-keyshortcuts="Control+K Meta+K"
          title={`Ask ChurnGuard (${mod === '⌘' ? '⌘K' : 'Ctrl+K'})`}
          className="flex h-9 items-center gap-2 rounded-lg bg-hero px-3 text-[13px] font-semibold text-hero-foreground shadow-sm ring-1 ring-white/10 transition-colors hover:bg-hero/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
        >
          <AgentIcon className="size-4" />
          <span className="hidden sm:inline">Ask ChurnGuard</span>
          <span className="sr-only sm:hidden">Ask ChurnGuard</span>
          <kbd className="hidden rounded border border-white/20 px-1.5 py-px font-sans text-[11px] font-medium text-hero-muted md:inline dark:border-primary-foreground/25 dark:text-primary-foreground/70">
            {mod === '⌘' ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}
