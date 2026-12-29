import { generateOtpCode, generateOtpSalt, hashOtpCode, verifyOtpCode } from './otp.util';

describe('otp.util', () => {
  it('generates a 6-digit numeric OTP code', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateOtpCode()).toMatch(/^\d{6}$/);
    }
  });

  it('hashes with salt and verifies in constant time', () => {
    const saltA = generateOtpSalt();
    const saltB = generateOtpSalt();
    const hashA = hashOtpCode(saltA, '123456');
    const hashB = hashOtpCode(saltB, '123456');

    expect(hashA).not.toBe(hashB);
    expect(verifyOtpCode(saltA, '123456', hashA)).toBe(true);
    expect(verifyOtpCode(saltA, '654321', hashA)).toBe(false);
    expect(verifyOtpCode(saltA, '123456', 'deadbeef')).toBe(false);
  });
});
