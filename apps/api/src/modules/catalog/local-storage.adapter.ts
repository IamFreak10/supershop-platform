import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  SignedUploadInput,
  SignedUploadResult,
  StorageAdapter,
} from './storage-adapter.interface';

const EXTENSION_BY_TYPE: Record<SignedUploadInput['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Development placeholder implementing the StorageAdapter contract.
 * Replace with an S3/R2 signed-URL implementation for staging and production.
 */
@Injectable()
export class LocalStorageAdapter implements StorageAdapter {
  getPublicUrl(objectKey: string): string {
    return `${this.baseUrl()}/${objectKey}`;
  }

  private baseUrl(): string {
    return process.env.MEDIA_BASE_URL ?? 'http://localhost:3000/media-dev';
  }

  async createSignedUploadUrl(input: SignedUploadInput): Promise<SignedUploadResult> {
    const ext = EXTENSION_BY_TYPE[input.contentType];
    const objectKey = `tenants/${input.tenantId}/products/${randomUUID()}.${ext}`;
    const baseUrl = this.baseUrl();
    return {
      uploadUrl: `${baseUrl}/upload/${objectKey}?expiresIn=300`,
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
      expiresInSeconds: 300,
      requiredHeaders: {
        'Content-Type': input.contentType,
      },
    };
  }
}
