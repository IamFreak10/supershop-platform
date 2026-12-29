export type AllowedImageContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface SignedUploadInput {
  tenantId: string;
  fileName: string;
  contentType: AllowedImageContentType;
  sizeBytes: number;
}

export interface SignedUploadResult {
  uploadUrl: string;
  objectKey: string;
  publicUrl: string;
  expiresInSeconds: number;
  requiredHeaders: Record<string, string>;
}

export interface StorageAdapter {
  readonly driverName?: string;
  createSignedUploadUrl(input: SignedUploadInput): Promise<SignedUploadResult>;
  getPublicUrl(objectKey: string): string;
  deleteObject?(objectKey: string): Promise<void>;
}

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');
