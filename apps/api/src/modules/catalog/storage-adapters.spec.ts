import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppEnvironment } from '@supershop/config';
import { LocalStorageAdapter, matchesImageMagicBytes } from './local-storage.adapter';
import { S3StorageAdapter } from './s3-storage.adapter';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const JPEG_MAGIC = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const PNG_MAGIC = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_MAGIC = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x04, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
]);

describe('LocalStorageAdapter', () => {
  let tempDir = '';
  let adapter: LocalStorageAdapter;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'supershop-media-test-'));
    const env = {
      NODE_ENV: 'test',
      API_PORT: 3000,
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      CORS_ORIGIN: 'http://localhost:3001',
      SESSION_TTL_HOURS: 24,
      REFRESH_TTL_DAYS: 30,
      STORAGE_DRIVER: 'local',
      MEDIA_BASE_URL: 'http://localhost:3000/api/v1/media',
      MEDIA_LOCAL_DIR: tempDir,
      MEDIA_SIGNING_SECRET: 'test-signing-secret-123456',
      OTP_DRIVER: 'noop',
      PUSH_DRIVER: 'noop',
    } as AppEnvironment;
    adapter = new LocalStorageAdapter(env);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('signs upload URLs, verifies signatures, stores and reads valid images, and deletes them', async () => {
    const signed = await adapter.createSignedUploadUrl({
      tenantId: TENANT_ID,
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 1024,
    });
    const parsed = new URL(signed.uploadUrl);
    const fileName = parsed.pathname.split('/').pop() ?? '';
    const expiresUnix = Number(parsed.searchParams.get('expires'));
    const maxBytes = Number(parsed.searchParams.get('maxBytes'));
    const sig = parsed.searchParams.get('sig') ?? '';

    const key = adapter.verifyUploadSignature({
      tenantId: TENANT_ID,
      fileName,
      contentType: 'image/jpeg',
      maxBytes,
      expiresUnix,
      sig,
    });
    expect(key).toBe(signed.objectKey);

    await adapter.writeObject(key, 'image/jpeg', JPEG_MAGIC);
    const stored = await adapter.readObject(key);
    expect(stored?.contentType).toBe('image/jpeg');
    expect(stored?.data.equals(JPEG_MAGIC)).toBe(true);

    await adapter.deleteObject(key);
    expect(await adapter.readObject(key)).toBeNull();
  });

  it('rejects tampered signatures, expired URLs, mismatched magic bytes, and path traversal', async () => {
    const signed = await adapter.createSignedUploadUrl({
      tenantId: TENANT_ID,
      fileName: 'photo.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 1024,
    });
    const parsed = new URL(signed.uploadUrl);
    const fileName = parsed.pathname.split('/').pop() ?? '';
    const expiresUnix = Number(parsed.searchParams.get('expires'));
    const maxBytes = Number(parsed.searchParams.get('maxBytes'));
    const sig = parsed.searchParams.get('sig') ?? '';

    expect(() =>
      adapter.verifyUploadSignature({
        tenantId: TENANT_ID,
        fileName,
        contentType: 'image/jpeg',
        maxBytes,
        expiresUnix,
        sig: `${sig.slice(0, -1)}x`,
      }),
    ).toThrow(/signature/i);

    expect(() =>
      adapter.verifyUploadSignature({
        tenantId: TENANT_ID,
        fileName,
        contentType: 'image/jpeg',
        maxBytes,
        expiresUnix: Math.floor(Date.now() / 1000) - 5,
        sig,
      }),
    ).toThrow(/expired/i);

    await expect(
      adapter.writeObject(signed.objectKey, 'image/jpeg', Buffer.from('<script>alert(1)</script>')),
    ).rejects.toThrow(/image type/i);

    expect(() =>
      adapter.verifyUploadSignature({
        tenantId: '../escape',
        fileName,
        contentType: 'image/jpeg',
        maxBytes,
        expiresUnix,
        sig,
      }),
    ).toThrow(/path/i);
  });

  it('validates JPEG, PNG, and WEBP magic bytes', () => {
    expect(matchesImageMagicBytes(JPEG_MAGIC, 'image/jpeg')).toBe(true);
    expect(matchesImageMagicBytes(PNG_MAGIC, 'image/png')).toBe(true);
    expect(matchesImageMagicBytes(WEBP_MAGIC, 'image/webp')).toBe(true);
    expect(matchesImageMagicBytes(PNG_MAGIC, 'image/jpeg')).toBe(false);
  });
});

describe('S3StorageAdapter', () => {
  it('generates SigV4 presigned PUT URLs for path-style R2/MinIO endpoints', () => {
    const adapter = new S3StorageAdapter({
      bucket: 'supershop-media',
      region: 'auto',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      endpoint: 'https://account123.r2.cloudflarestorage.com',
      forcePathStyle: true,
      publicBaseUrl: 'https://cdn.supershop.test',
    });

    const url = new URL(
      adapter.presignPutUrl(
        `tenants/${TENANT_ID}/products/abc.jpg`,
        'image/jpeg',
        new Date('2026-12-29T12:00:00Z'),
      ),
    );
    expect(url.origin).toBe('https://account123.r2.cloudflarestorage.com');
    expect(url.pathname).toBe(`/supershop-media/tenants/${TENANT_ID}/products/abc.jpg`);
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(url.searchParams.get('X-Amz-Credential')).toBe(
      'AKIAEXAMPLE/20261229/auto/s3/aws4_request',
    );
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261229T120000Z');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(adapter.getPublicUrl(`tenants/${TENANT_ID}/products/abc.jpg`)).toBe(
      `https://cdn.supershop.test/tenants/${TENANT_ID}/products/abc.jpg`,
    );
  });

  it('uses virtual-hosted URLs for standard AWS S3', () => {
    const adapter = new S3StorageAdapter({
      bucket: 'my-bucket',
      region: 'ap-southeast-1',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      publicBaseUrl: 'https://cdn.example.com/',
    });

    const url = new URL(
      adapter.presignPutUrl(
        `tenants/${TENANT_ID}/products/item.png`,
        'image/png',
        new Date('2026-12-29T12:00:00Z'),
      ),
    );
    expect(url.origin).toBe('https://my-bucket.s3.ap-southeast-1.amazonaws.com');
    expect(url.pathname).toBe(`/tenants/${TENANT_ID}/products/item.png`);
  });
});
