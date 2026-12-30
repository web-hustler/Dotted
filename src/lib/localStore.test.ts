import { describe, expect, it, beforeEach } from 'vitest';
import {
  loadLocalState,
  saveLocalState,
  clearAllLocalData,
  STORAGE_KEYS,
} from './localStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('localStore', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMemoryStorage() },
      configurable: true,
    });
  });

  it('returns fallback when key is missing', () => {
    expect(loadLocalState(STORAGE_KEYS.projects, ['default'])).toEqual(['default']);
  });

  it('round-trips JSON state cleanly', () => {
    const sample = [{ id: 'p1', title: 'Brand Refresh' }];
    expect(saveLocalState(STORAGE_KEYS.projects, sample)).toBe(true);
    expect(loadLocalState(STORAGE_KEYS.projects, [])).toEqual(sample);
  });

  it('returns fallback on malformed JSON', () => {
    globalThis.window.localStorage.setItem(STORAGE_KEYS.pins, '{bad-json');
    expect(loadLocalState(STORAGE_KEYS.pins, [1, 2])).toEqual([1, 2]);
  });

  it('clears only dotted.* keys', () => {
    globalThis.window.localStorage.setItem(STORAGE_KEYS.projects, '[]');
    globalThis.window.localStorage.setItem(STORAGE_KEYS.comments, '{}');
    globalThis.window.localStorage.setItem('other.app', 'keep');

    clearAllLocalData();

    expect(globalThis.window.localStorage.getItem(STORAGE_KEYS.projects)).toBeNull();
    expect(globalThis.window.localStorage.getItem(STORAGE_KEYS.comments)).toBeNull();
    expect(globalThis.window.localStorage.getItem('other.app')).toBe('keep');
  });
});
