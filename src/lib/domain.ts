export type VersionStatus =
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved_locked';

export type ProjectBucket = 'needs_you' | 'waiting_on_client' | 'approved';

export type PlanTier = 'free' | 'studio_pro';

export interface RevisionSummary {
  used: number;
  limit: number;
  limitReached: boolean;
  label: string;
}

export interface VersionRecord {
  id: string;
  versionNumber: number;
  countsAsRevision: boolean;
  waivedAsDesignerError: boolean;
  status: VersionStatus;
}

const ALLOWED_TRANSITIONS: Record<VersionStatus, ReadonlyArray<VersionStatus>> = {
  draft: ['in_review'],
  in_review: ['changes_requested', 'approved_locked'],
  changes_requested: ['in_review', 'approved_locked'],
  approved_locked: [],
};

export function canTransitionVersion(
  from: VersionStatus,
  to: VersionStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isValidPinCoord(pct: number): boolean {
  return Number.isFinite(pct) && pct >= 0 && pct <= 100;
}

export function calculateRevisionSummary(
  versions: ReadonlyArray<VersionRecord>,
  limit: number,
): RevisionSummary {
  const used = versions.filter(
    (v) => v.versionNumber > 1 && v.countsAsRevision && !v.waivedAsDesignerError,
  ).length;
  const safeLimit = Math.max(0, limit);
  const limitReached = used >= safeLimit;
  return {
    used,
    limit: safeLimit,
    limitReached,
    label: limitReached ? 'Included revisions used' : `${used} of ${safeLimit} revisions used`,
  };
}

export function canApproveVersion(
  version: VersionRecord,
  latestPublishedVersionNumber: number,
): { ok: boolean; reason?: string } {
  if (version.status === 'approved_locked') {
    return { ok: false, reason: 'This version is already approved and locked.' };
  }
  if (version.status === 'draft') {
    return { ok: false, reason: 'Draft versions cannot be approved.' };
  }
  if (version.versionNumber < latestPublishedVersionNumber) {
    return { ok: false, reason: 'Cannot approve an older version.' };
  }
  return { ok: true };
}
