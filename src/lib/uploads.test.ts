import { describe, expect, it } from 'vitest';
import { formatBytes, MAX_ARTWORK_BYTES, validateArtworkUpload } from './uploads';

describe('validateArtworkUpload', () => {
  it('accepts valid PNG, JPG, and WebP files under 25 MB', () => {
    expect(validateArtworkUpload({ name: 'hero.png', type: 'image/png', size: 1024 }).ok).toBe(true);
    expect(validateArtworkUpload({ name: 'cards.jpg', type: 'image/jpeg', size: 2048 }).ok).toBe(true);
    expect(validateArtworkUpload({ name: 'footer.webp', type: 'image/webp', size: 4096 }).ok).toBe(true);
  });

  it('rejects raw SVG to prevent stored XSS', () => {
    const res = validateArtworkUpload({ name: 'bad.svg', type: 'image/svg+xml', size: 512 });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('PNG, JPG, or WebP');
  });

  it('rejects files over 25 MB', () => {
    const res = validateArtworkUpload({
      name: 'huge.png',
      type: 'image/png',
      size: MAX_ARTWORK_BYTES + 1,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('25 MB');
  });
});

describe('formatBytes', () => {
  it('formats B, KB, and MB cleanly', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
