export interface SignedUploadInput {
  tenantId: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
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
  createSignedUploadUrl(input: SignedUploadInput): Promise<SignedUploadResult>;
  getPublicUrl(objectKey: string): string;
}

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');
