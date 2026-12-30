import { parseEnvironment } from '@supershop/config';

const baseEnvironment = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/supershop',
  REDIS_URL: 'redis://localhost:6379',
  CORS_ORIGIN: 'http://localhost:3001',
};

describe('SSLCommerz environment safeguards', () => {
  it('keeps sandbox payments disabled by default', () => {
    expect(parseEnvironment(baseEnvironment).SSLCOMMERZ_DRIVER).toBe('disabled');
  });

  it('requires sandbox credentials and a public HTTPS callback URL', () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment,
        SSLCOMMERZ_DRIVER: 'sandbox',
        SSLCOMMERZ_STORE_ID: 'sandbox-store',
        SSLCOMMERZ_STORE_PASSWORD: 'sandbox-password',
        SSLCOMMERZ_CALLBACK_BASE_URL: 'http://localhost:3000',
      }),
    ).toThrow();
  });

  it('accepts sandbox configuration with credentials and HTTPS callbacks outside production', () => {
    const env = parseEnvironment({
      ...baseEnvironment,
      SSLCOMMERZ_DRIVER: 'sandbox',
      SSLCOMMERZ_STORE_ID: 'sandbox-store',
      SSLCOMMERZ_STORE_PASSWORD: 'sandbox-password',
      SSLCOMMERZ_CALLBACK_BASE_URL: 'https://tunnel.example.test',
    });

    expect(env.SSLCOMMERZ_DRIVER).toBe('sandbox');
  });

  it('prevents enabling the sandbox driver in production', () => {
    expect(() =>
      parseEnvironment({
        ...baseEnvironment,
        NODE_ENV: 'production',
        STORAGE_DRIVER: 's3',
        S3_BUCKET: 'bucket',
        S3_REGION: 'region',
        S3_ACCESS_KEY_ID: 'key',
        S3_SECRET_ACCESS_KEY: 'secret',
        MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.test',
        SSLCOMMERZ_DRIVER: 'sandbox',
        SSLCOMMERZ_STORE_ID: 'sandbox-store',
        SSLCOMMERZ_STORE_PASSWORD: 'sandbox-password',
        SSLCOMMERZ_CALLBACK_BASE_URL: 'https://tunnel.example.test',
      }),
    ).toThrow();
  });
});
