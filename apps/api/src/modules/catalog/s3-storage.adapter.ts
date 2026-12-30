import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { DomainError } from '../../common/errors/domain-error';
import { EXTENSION_BY_TYPE, MAX_UPLOAD_BYTES } from './local-storage.adapter';
import type {
  SignedUploadInput,
  SignedUploadResult,
  StorageAdapter,
} from './storage-adapter.interface';

const UPLOAD_EXPIRES_SECONDS = 300;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeKeyPath(objectKey: string): string {
  return objectKey.split('/').map(encodeRfc3986).join('/');
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export interface S3StorageConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  endpoint?: string;
  forcePathStyle?: boolean;
}

/**
 * Zero-dependency AWS Signature Version 4 adapter supporting AWS S3,
 * Cloudflare R2, MinIO, and other S3-compatible object stores.
 */
@Injectable()
export class S3StorageAdapter implements StorageAdapter {
  readonly driverName = 's3';
  private readonly publicBaseUrl: string;
  private readonly endpointUrl: URL;
  private readonly forcePathStyle: boolean;

  constructor(private readonly config: S3StorageConfig) {
    this.publicBaseUrl = config.publicBaseUrl.replace(/\/+$/, '');
    this.endpointUrl = new URL(config.endpoint ?? `https://s3.${config.region}.amazonaws.com`);
    this.forcePathStyle = config.forcePathStyle ?? Boolean(config.endpoint);
  }

  static fromEnvironment(env: AppEnvironment): S3StorageAdapter {
    if (
      !env.S3_BUCKET ||
      !env.S3_REGION ||
      !env.S3_ACCESS_KEY_ID ||
      !env.S3_SECRET_ACCESS_KEY ||
      !env.MEDIA_PUBLIC_BASE_URL
    ) {
      throw new Error('Incomplete S3 storage configuration.');
    }
    return new S3StorageAdapter({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      publicBaseUrl: env.MEDIA_PUBLIC_BASE_URL,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    });
  }

  getPublicUrl(objectKey: string): string {
    return `${this.publicBaseUrl}/${encodeKeyPath(objectKey)}`;
  }

  private resolveTarget(objectKey: string): { host: string; canonicalUri: string; origin: string } {
    const encodedKey = encodeKeyPath(objectKey);
    const basePath = this.endpointUrl.pathname.replace(/\/+$/, '');
    if (this.forcePathStyle) {
      return {
        host: this.endpointUrl.host,
        canonicalUri: `${basePath}/${encodeRfc3986(this.config.bucket)}/${encodedKey}`,
        origin: `${this.endpointUrl.protocol}//${this.endpointUrl.host}`,
      };
    }
    const virtualHost = `${this.config.bucket}.${this.endpointUrl.host}`;
    return {
      host: virtualHost,
      canonicalUri: `${basePath}/${encodedKey}`,
      origin: `${this.endpointUrl.protocol}//${virtualHost}`,
    };
  }

  private buildSigningKey(dateStamp: string): Buffer {
    const kDate = hmacSha256(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.config.region);
    const kService = hmacSha256(kRegion, 's3');
    return hmacSha256(kService, 'aws4_request');
  }

  async createSignedUploadUrl(input: SignedUploadInput): Promise<SignedUploadResult> {
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_BYTES) {
      throw DomainError.badRequest('File size exceeds the 5 MB limit.');
    }
    const ext = EXTENSION_BY_TYPE[input.contentType];
    const objectKey = `tenants/${input.tenantId}/products/${randomUUID()}.${ext}`;
    const uploadUrl = this.presignPutUrl(objectKey, input.contentType, new Date());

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

  presignPutUrl(objectKey: string, contentType: string, now: Date): string {
    const { amzDate, dateStamp } = formatAmzDate(now);
    const { host, canonicalUri, origin } = this.resolveTarget(objectKey);
    const credentialScope = `${dateStamp}/${this.config.region}/s3/aws4_request`;

    const queryParams: Array<[string, string]> = [
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
      ['X-Amz-Credential', `${this.config.accessKeyId}/${credentialScope}`],
      ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(UPLOAD_EXPIRES_SECONDS)],
      ['X-Amz-SignedHeaders', 'content-type;host'],
    ];
    queryParams.sort(([a], [b]) => a.localeCompare(b));

    const canonicalQuery = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join('&');
    const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
    const canonicalRequest = [
      'PUT',
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      'content-type;host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const signature = hmacSha256(this.buildSigningKey(dateStamp), stringToSign).toString('hex');
    return `${origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  async deleteObject(objectKey: string): Promise<void> {
    const now = new Date();
    const { amzDate, dateStamp } = formatAmzDate(now);
    const { host, canonicalUri, origin } = this.resolveTarget(objectKey);
    const credentialScope = `${dateStamp}/${this.config.region}/s3/aws4_request`;
    const payloadHash = sha256Hex('');
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const canonicalRequest = [
      'DELETE',
      canonicalUri,
      '',
      canonicalHeaders,
      'host;x-amz-content-sha256;x-amz-date',
      payloadHash,
    ].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');
    const signature = hmacSha256(this.buildSigningKey(dateStamp), stringToSign).toString('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${credentialScope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`;

    try {
      await fetch(`${origin}${canonicalUri}`, {
        method: 'DELETE',
        headers: {
          'x-amz-date': amzDate,
          'x-amz-content-sha256': payloadHash,
          Authorization: authorization,
        },
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Best-effort object cleanup after DB deletion commits.
    }
  }
}
