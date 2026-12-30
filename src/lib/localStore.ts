// Safe localStorage persistence helpers for local-first mode.
// All keys live under the `dotted.` namespace so resetting is predictable.

const STORAGE_PREFIX = 'dotted.';

export const STORAGE_KEYS = {
  projects: 'dotted.projects.v1',
  pins: 'dotted.pins.v1',
  comments: 'dotted.comments.v1',
  drafts: 'dotted.drafts.v1',
  tasks: 'dotted.tasks.v1',
  changeRequests: 'dotted.changes.v1',
  approvals: 'dotted.approvals.v1',
  activeProjectId: 'dotted.activeProject.v1',
  uploadedPreview: 'dotted.uploadedPreview.v1',
  archivedProjects: 'dotted.archived.v1',
  revokedLinks: 'dotted.revokedLinks.v1',
} as const;

export function loadLocalState<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocalState<T>(key: string, value: T): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearAllLocalData(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore storage access errors
  }
}
