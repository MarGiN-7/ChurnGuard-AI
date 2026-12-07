'use client';

import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { ClipboardList, LayoutDashboard } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/', label: 'Risk dashboard', icon: LayoutDashboard },
  { href: '/actions', label: 'Action board', icon: ClipboardList },
];

export function AppHeader() {
  const pathname = usePathname();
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
        <ThemeToggle />
      </div>
    </header>
  );
}
