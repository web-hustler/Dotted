import { describe, expect, it } from 'vitest';
import {
  calculateRevisionSummary,
  canApproveVersion,
  canTransitionVersion,
  isValidPinCoord,
  type VersionRecord,
} from './domain';
import { parseAppEnv } from './env';

describe('parseAppEnv', () => {
  it('returns unconfigured when variables are missing', () => {
    const parsed = parseAppEnv({});
    expect(parsed.isSupabaseConfigured).toBe(false);
    expect(parsed.supabaseUrl).toBeNull();
  });

  it('rejects non-http urls', () => {
    const parsed = parseAppEnv({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_ANON_KEY: 'abc',
    });
    expect(parsed.isSupabaseConfigured).toBe(false);
  });

  it('accepts valid supabase config', () => {
    const parsed = parseAppEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon-key',
    });
    expect(parsed.isSupabaseConfigured).toBe(true);
    expect(parsed.supabaseUrl).toBe('https://example.supabase.co');
  });
});

describe('version state machine', () => {
  it('allows valid review transitions', () => {
    expect(canTransitionVersion('draft', 'in_review')).toBe(true);
    expect(canTransitionVersion('in_review', 'changes_requested')).toBe(true);
    expect(canTransitionVersion('in_review', 'approved_locked')).toBe(true);
    expect(canTransitionVersion('changes_requested', 'approved_locked')).toBe(true);
  });

  it('blocks any transition out of approved_locked', () => {
    expect(canTransitionVersion('approved_locked', 'draft')).toBe(false);
    expect(canTransitionVersion('approved_locked', 'in_review')).toBe(false);
    expect(canTransitionVersion('approved_locked', 'changes_requested')).toBe(false);
  });
});

describe('pin coordinates', () => {
  it('accepts 0 to 100 inclusive', () => {
    expect(isValidPinCoord(0)).toBe(true);
    expect(isValidPinCoord(48.25)).toBe(true);
    expect(isValidPinCoord(100)).toBe(true);
  });

  it('rejects out of range or non-finite values', () => {
    expect(isValidPinCoord(-0.1)).toBe(false);
    expect(isValidPinCoord(100.1)).toBe(false);
    expect(isValidPinCoord(Number.NaN)).toBe(false);
  });
});

describe('revision meter', () => {
  it('does not count V1 or waived designer-error fixes', () => {
    const versions: VersionRecord[] = [
      { id: '1', versionNumber: 1, countsAsRevision: false, waivedAsDesignerError: false, status: 'in_review' },
      { id: '2', versionNumber: 2, countsAsRevision: true, waivedAsDesignerError: true, status: 'in_review' },
      { id: '3', versionNumber: 3, countsAsRevision: true, waivedAsDesignerError: false, status: 'in_review' },
    ];
    const summary = calculateRevisionSummary(versions, 2);
    expect(summary.used).toBe(1);
    expect(summary.limitReached).toBe(false);
    expect(summary.label).toBe('1 of 2 revisions used');
  });

  it('flags limit reached with exact copy', () => {
    const versions: VersionRecord[] = [
      { id: '1', versionNumber: 1, countsAsRevision: false, waivedAsDesignerError: false, status: 'in_review' },
      { id: '2', versionNumber: 2, countsAsRevision: true, waivedAsDesignerError: false, status: 'in_review' },
      { id: '3', versionNumber: 3, countsAsRevision: true, waivedAsDesignerError: false, status: 'in_review' },
    ];
    const summary = calculateRevisionSummary(versions, 2);
    expect(summary.limitReached).toBe(true);
    expect(summary.label).toBe('Included revisions used');
  });
});

describe('approval eligibility', () => {
  it('rejects older versions and already locked versions', () => {
    const old: VersionRecord = { id: '1', versionNumber: 1, countsAsRevision: false, waivedAsDesignerError: false, status: 'in_review' };
    expect(canApproveVersion(old, 2).ok).toBe(false);

    const locked: VersionRecord = { id: '2', versionNumber: 2, countsAsRevision: true, waivedAsDesignerError: false, status: 'approved_locked' };
    expect(canApproveVersion(locked, 2).ok).toBe(false);

    const current: VersionRecord = { id: '3', versionNumber: 3, countsAsRevision: true, waivedAsDesignerError: false, status: 'in_review' };
    expect(canApproveVersion(current, 3).ok).toBe(true);
  });
});
