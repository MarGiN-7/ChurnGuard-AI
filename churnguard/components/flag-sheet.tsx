'use client';

import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatCurrency } from '@/lib/format';
import { ACTION_TYPES, type ActionType, MAX_ASSIGNEE, MAX_NOTES } from '@/lib/workflow';
import { cn } from '@/lib/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, Gift, Loader2, Mail, Phone } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

export interface FlagTarget {
  customerKey: string;
  spend: string;
  risk: string;
}

const TYPE_ICON: Record<ActionType, typeof Phone> = {
  Call: Phone,
  Email: Mail,
  Offer: Gift,
  Escalate: AlertOctagon,
};

/** Slide-over form that creates one retention action for a customer. */
export function FlagSheet({ target, onClose }: { target: FlagTarget | null; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const ids = { assignee: useId(), notes: useId(), type: useId() };
  const [assignee, setAssignee] = useState('');
  const [actionType, setActionType] = useState<ActionType>('Call');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Keep the assignee between flags (one person often works a list); reset the rest.
  useEffect(() => {
    if (target) {
      setActionType('Call');
      setNotes('');
      setError(null);
    }
  }, [target]);

  const create = useMutation({
    mutationFn: async () => {
      const r = await fetch('/api/actions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customerKey: target?.customerKey, assignedTo: assignee, actionType, notes }),
      });
      const body = await r.json().catch(() => ({}));
      return { status: r.status, body } as { status: number; body: { error?: string; actionId?: string } };
    },
    onSuccess: ({ status, body }) => {
      if (status === 201) {
        toast({ tone: 'success', title: `Customer #${target?.customerKey} flagged`, description: `${actionType} assigned to ${assignee}.` });
        qc.invalidateQueries({ queryKey: ['actions'] });
        qc.invalidateQueries({ queryKey: ['action-summary'] });
        onClose();
      } else if (status === 409) {
        toast({ tone: 'info', title: `Customer #${target?.customerKey} is already flagged`, description: body.error });
        onClose();
      } else {
        setError(body.error ?? 'The action could not be saved.');
      }
    },
    onError: () => setError('Network error. Your input is kept; try again.'),
  });

  const valid = assignee.trim().length > 0 && assignee.length <= MAX_ASSIGNEE && notes.length <= MAX_NOTES;

  return (
    <Sheet open={target != null} onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-6 bg-card sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-xl tracking-tight">Flag for retention</SheetTitle>
          <SheetDescription>
            {target && (
              <>
                Customer <span className="font-semibold text-foreground">#{target.customerKey}</span> · {target.risk} risk ·{' '}
                {formatCurrency(target.spend)} lifetime spend
              </>
            )}
          </SheetDescription>
        </SheetHeader>

        <form
          className="flex flex-1 flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !create.isPending) create.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <label htmlFor={ids.assignee} className="text-sm font-medium">Assignee</label>
            <input
              id={ids.assignee}
              required
              maxLength={MAX_ASSIGNEE}
              autoComplete="off"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="e.g. Priya Shah"
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>

          <fieldset className="grid gap-1.5">
            <legend id={ids.type} className="mb-1.5 text-sm font-medium">Action type</legend>
            <div role="radiogroup" aria-labelledby={ids.type} className="grid grid-cols-2 gap-2">
              {ACTION_TYPES.map((t) => {
                const Icon = TYPE_ICON[t];
                const on = actionType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setActionType(t)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                      on ? 'border-primary bg-accent text-foreground' : 'border-border text-muted-foreground hover:text-foreground',
                      on && t === 'Escalate' && 'border-risk-high text-risk-high-ink',
                    )}
                  >
                    <Icon className="size-4" aria-hidden /> {t}
                  </button>
                );
              })}
            </div>
            {actionType === 'Escalate' && (
              <p className="text-xs text-muted-foreground">Open escalations raise a team-wide alert within a few minutes.</p>
            )}
          </fieldset>

          <div className="grid gap-1.5">
            <label htmlFor={ids.notes} className="flex justify-between text-sm font-medium">
              Notes <span className="font-normal text-muted-foreground tabular-nums">{notes.length}/{MAX_NOTES}</span>
            </label>
            <textarea
              id={ids.notes}
              rows={5}
              maxLength={MAX_NOTES}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Context for whoever picks this up"
              className="resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>

          {error && <p role="alert" className="rounded-lg bg-muted p-3 text-sm text-destructive">{error}</p>}

          <div className="mt-auto flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>Cancel</Button>
            <Button type="submit" disabled={!valid || create.isPending}>
              {create.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Create action
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
