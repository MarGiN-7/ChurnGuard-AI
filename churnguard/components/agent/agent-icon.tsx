import { Sparkles } from 'lucide-react';

/** The one icon for every agent entry point (header, row and card actions, Agent Suggested tab). */
export function AgentIcon({ className = 'size-4' }: { className?: string }) {
  return <Sparkles className={className} aria-hidden />;
}
