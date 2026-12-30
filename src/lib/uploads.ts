// Validation helpers for Dotted client uploads & revision waivers (shared between UI and tests)
export const ALLOWED_ARTWORK_MIME = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_ARTWORK_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_AUDIO_DURATION_SEC = 120; // 2 minutes

export function validateArtworkUpload(file: { type: string; size: number; name: string }): {
  ok: boolean;
  error?: string;
} {
  if (!ALLOWED_ARTWORK_MIME.includes(file.type as (typeof ALLOWED_ARTWORK_MIME)[number])) {
    return {
      ok: false,
      error: `Unsupported file type (${file.type || 'unknown'}). Upload PNG, JPG, or WebP.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'File is empty.' };
  }
  if (file.size > MAX_ARTWORK_BYTES) {
    return { ok: false, error: 'File exceeds the 25 MB limit per layer.' };
  }
  return { ok: true };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
