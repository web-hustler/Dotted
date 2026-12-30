import crypto from 'node:crypto';

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateShareToken(): string {
  // 256 bits of entropy, URL-safe base64
  return crypto.randomBytes(32).toString('base64url');
}

export function generateOtpCode(): string {
  // CSPRNG 6-digit one-time approval code
  return String(crypto.randomInt(100000, 1000000));
}

export function generateReceiptId(): string {
  const bytes = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `#AP-${bytes}`;
}
