import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export function generateOtpCode(): string {
  return randomInt(100000, 1000000).toString();
}

export function generateOtpSalt(): string {
  return randomBytes(16).toString('hex');
}

export function hashOtpCode(salt: string, code: string): string {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

export function verifyOtpCode(
  salt: string,
  candidateCode: string,
  expectedHashHex: string,
): boolean {
  const actualHex = hashOtpCode(salt, candidateCode);
  const actual = Buffer.from(actualHex, 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}
