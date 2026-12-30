import { AlertTriangle, CheckCircle2, CircleDot, FileEdit, Lock } from 'lucide-react';
import type { VersionStatus } from '@/lib/domain';

export function StatusBadge({ status }: { status: VersionStatus }) {
  switch (status) {
    case 'approved_locked':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-control border border-status-resolved/30 bg-status-resolved/10 px-2 py-0.5 text-xs font-medium text-status-resolved">
          <Lock className="h-3 w-3" aria-hidden="true" />
          Approved &amp; Locked
        </span>
      );
    case 'changes_requested':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-control border border-status-open/30 bg-status-open/10 px-2 py-0.5 text-xs font-medium text-status-open">
          <CircleDot className="h-3 w-3" aria-hidden="true" />
          Changes requested
        </span>
      );
    case 'in_review':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-control border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent-text">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          In review
        </span>
      );
    case 'draft':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-control border border-border bg-elevated px-2 py-0.5 text-xs font-medium text-text-secondary">
          <FileEdit className="h-3 w-3" aria-hidden="true" />
          Draft
        </span>
      );
  }
}

export function ConflictBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-control border border-status-conflict/30 bg-status-conflict/10 px-2 py-0.5 text-xs font-medium text-status-conflict">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      {count} {count === 1 ? 'conflict' : 'conflicts'}
    </span>
  );
}
