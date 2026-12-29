import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { DomainError } from '../../common/errors/domain-error';
import { APP_ENV } from '../config/config.module';
import type {
  AllowedImageContentType,
  SignedUploadInput,
  SignedUploadResult,
  StorageAdapter,
} from './storage-adapter.interface';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const UPLOAD_EXPIRES_SECONDS = 300;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT_IMAGE_FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

export const EXTENSION_BY_TYPE: Record<AllowedImageContentType, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const TYPE_BY_EXTENSION: Record<'jpg' | 'png' | 'webp', AllowedImageContentType> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function isValidProductImagePath(tenantId: string, fileName: string): boolean {
  return UUID_PATTERN.test(tenantId) && PRODUCT_IMAGE_FILENAME_PATTERN.test(fileName);
}

export function expectedContentTypeForFile(fileName: string): AllowedImageContentType | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.jpg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

export function matchesImageMagicBytes(
  buffer: Buffer,
  contentType: AllowedImageContentType,
): boolean {
  if (buffer.length < 12) return false;
  if (contentType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (contentType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  // WEBP: "RIFF" <4-byte size> "WEBP"
  return (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

/**
 * Local disk storage adapter with HMAC-signed upload URLs and real HTTP serving.
 * Used for local development and tests; production must use S3StorageAdapter.
 */
@Injectable()
export class LocalStorageAdapter implements StorageAdapter {
  readonly driverName = 'local';
  private readonly signingSecret: string;
  private readonly rootDir: string;

  constructor(@Inject(APP_ENV) private readonly env: AppEnvironment) {
    this.signingSecret = env.MEDIA_SIGNING_SECRET ?? randomBytes(32).toString('hex');
    this.rootDir = resolve(process.cwd(), env.MEDIA_LOCAL_DIR ?? '.media-dev');
  }

  getPublicUrl(objectKey: string): string {
    return `${this.baseUrl()}/${objectKey}`;
  }

  private baseUrl(): string {
    const raw = this.env.MEDIA_BASE_URL ?? `http://localhost:${this.env.API_PORT}/api/v1/media`;
    return raw.replace(/\/+$/, '');
  }

  private computeSignature(
    objectKey: string,
    contentType: AllowedImageContentType,
    maxBytes: number,
    expiresUnix: number,
  ): string {
    const payload = `${objectKey}\n${contentType}\n${maxBytes}\n${expiresUnix}`;
    return createHmac('sha256', this.signingSecret).update(payload).digest('hex');
  }

  private resolveSafePath(objectKey: string): string {
    const segments = objectKey.split('/');
    if (
      segments.length !== 4 ||
      segments[0] !== 'tenants' ||
      segments[2] !== 'products' ||
      !isValidProductImagePath(segments[1] ?? '', segments[3] ?? '')
    ) {
      throw DomainError.badRequest('Invalid media object path.');
    }
    const resolved = resolve(this.rootDir, objectKey);
    if (!resolved.startsWith(`${this.rootDir}${sep}`)) {
      throw DomainError.badRequest('Invalid media object path.');
    }
    return resolved;
  }

  async createSignedUploadUrl(input: SignedUploadInput): Promise<SignedUploadResult> {
    if (!UUID_PATTERN.test(input.tenantId)) {
      throw DomainError.badRequest('Invalid tenant identifier for media upload.');
    }
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_BYTES) {
      throw DomainError.badRequest('File size exceeds the 5 MB limit.');
    }
    const ext = EXTENSION_BY_TYPE[input.contentType];
    const fileName = `${randomUUID()}.${ext}`;
    const objectKey = `tenants/${input.tenantId}/products/${fileName}`;
    const expiresUnix = Math.floor(Date.now() / 1000) + UPLOAD_EXPIRES_SECONDS;
    const maxBytes = Math.min(input.sizeBytes, MAX_UPLOAD_BYTES);
    const sig = this.computeSignature(objectKey, input.contentType, maxBytes, expiresUnix);

    const uploadUrl = `${this.baseUrl()}/upload/${input.tenantId}/products/${fileName}?expires=${expiresUnix}&maxBytes=${maxBytes}&sig=${sig}`;
    return {
      uploadUrl,
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
      expiresInSeconds: UPLOAD_EXPIRES_SECONDS,
      requiredHeaders: {
        'Content-Type': input.contentType,
      },
    };
  }

  verifyUploadSignature(params: {
    tenantId: string;
    fileName: string;
    contentType: AllowedImageContentType;
    maxBytes: number;
    expiresUnix: number;
    sig: string;
  }): string {
    if (!isValidProductImagePath(params.tenantId, params.fileName)) {
      throw DomainError.badRequest('Invalid media upload path.');
    }
    const expectedType = expectedContentTypeForFile(params.fileName);
    if (!expectedType || expectedType !== params.contentType) {
      throw DomainError.badRequest('Content-Type does not match file extension.');
    }
    if (
      !Number.isInteger(params.maxBytes) ||
      params.maxBytes <= 0 ||
      params.maxBytes > MAX_UPLOAD_BYTES
    ) {
      throw DomainError.badRequest('Invalid maxBytes signature parameter.');
    }
    const nowUnix = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(params.expiresUnix) || params.expiresUnix < nowUnix) {
      throw DomainError.forbidden('Upload URL has expired.');
    }

    const objectKey = `tenants/${params.tenantId}/products/${params.fileName}`;
    const expectedSig = this.computeSignature(
      objectKey,
      params.contentType,
      params.maxBytes,
      params.expiresUnix,
    );
    const receivedBuf = Buffer.from(params.sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (receivedBuf.length !== expectedBuf.length || !timingSafeEqual(receivedBuf, expectedBuf)) {
      throw DomainError.forbidden('Invalid upload signature.');
    }
    return objectKey;
  }

  async writeObject(
    objectKey: string,
    contentType: AllowedImageContentType,
    data: Buffer,
  ): Promise<void> {
    if (!matchesImageMagicBytes(data, contentType)) {
      throw DomainError.badRequest('Uploaded file contents do not match the declared image type.');
    }
    const targetPath = this.resolveSafePath(objectKey);
    await mkdir(dirname(targetPath), { recursive: true });
    const tempPath = `${targetPath}.${randomUUID()}.tmp`;
    await writeFile(tempPath, data);
    await rename(tempPath, targetPath);
  }

  async readObject(
    objectKey: string,
  ): Promise<{ data: Buffer; contentType: AllowedImageContentType } | null> {
    const targetPath = this.resolveSafePath(objectKey);
    if (!existsSync(targetPath)) {
      return null;
    }
    const contentType = expectedContentTypeForFile(targetPath);
    if (!contentType) {
      return null;
    }
    const data = await readFile(targetPath);
    return { data, contentType };
  }

  async deleteObject(objectKey: string): Promise<void> {
    try {
      const targetPath = this.resolveSafePath(objectKey);
      if (existsSync(targetPath)) {
        await unlink(targetPath);
      }
    } catch {
      // Best-effort local cleanup after database deletion has committed.
    }
  }
}
