import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from './password.util';

describe('password.util', () => {
  it('hashes and verifies matching passwords with scrypt', async () => {
    const hash = await hashPassword('StrongPass!123');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(hash).not.toContain('StrongPass!123');

    await expect(verifyPassword('StrongPass!123', hash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPass!123', hash)).resolves.toBe(false);
    await expect(verifyPassword('StrongPass!123', null)).resolves.toBe(false);
    await expect(verifyPassword('StrongPass!123', 'invalid-hash')).resolves.toBe(false);
  });

  it('produces unique opaque tokens and deterministic SHA-256 hashes', () => {
    const tokenA = generateOpaqueToken();
    const tokenB = generateOpaqueToken();
    expect(tokenA).not.toBe(tokenB);
    expect(hashToken(tokenA)).toBe(hashToken(tokenA));
    expect(hashToken(tokenA)).not.toBe(hashToken(tokenB));
    expect(hashToken(tokenA)).not.toBe(tokenA);
  });
});
