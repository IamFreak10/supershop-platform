import { Controller, Get, HttpCode, Param, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import {
  LocalStorageAdapter,
  MAX_UPLOAD_BYTES,
  isValidProductImagePath,
} from './local-storage.adapter';
import type { AllowedImageContentType } from './storage-adapter.interface';

const ALLOWED_TYPES = new Set<AllowedImageContentType>(['image/jpeg', 'image/png', 'image/webp']);

async function readRawBody(request: Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    request.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(
          new DomainError(
            413,
            'PAYLOAD_TOO_LARGE',
            'Uploaded file exceeds the allowed size limit.',
          ),
        );
        request.resume();
        return;
      }
      chunks.push(chunk);
    });

    request.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    request.on('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

@Controller('media')
export class MediaController {
  constructor(private readonly localStorage: LocalStorageAdapter) {}

  @Put('upload/:tenantId/products/:fileName')
  @HttpCode(200)
  async upload(
    @Param('tenantId') tenantId: string,
    @Param('fileName') fileName: string,
    @Query('expires') expiresRaw: string | undefined,
    @Query('maxBytes') maxBytesRaw: string | undefined,
    @Query('sig') sig: string | undefined,
    @Req() request: Request,
  ) {
    const rawContentType = (request.header('content-type') ?? '')
      .split(';')[0]
      ?.trim()
      .toLowerCase();
    if (!rawContentType || !ALLOWED_TYPES.has(rawContentType as AllowedImageContentType)) {
      throw DomainError.badRequest(
        'Only image/jpeg, image/png, and image/webp uploads are allowed.',
      );
    }
    const contentType = rawContentType as AllowedImageContentType;
    const expiresUnix = Number(expiresRaw);
    const maxBytes = Number(maxBytesRaw);
    if (!sig || !Number.isFinite(expiresUnix) || !Number.isFinite(maxBytes)) {
      throw DomainError.forbidden('Missing upload signature parameters.');
    }

    const objectKey = this.localStorage.verifyUploadSignature({
      tenantId,
      fileName,
      contentType,
      maxBytes,
      expiresUnix,
      sig,
    });

    const body = await readRawBody(request, Math.min(maxBytes, MAX_UPLOAD_BYTES));
    if (body.length === 0) {
      throw DomainError.badRequest('Uploaded image body is empty.');
    }
    await this.localStorage.writeObject(objectKey, contentType, body);

    return {
      objectKey,
      publicUrl: this.localStorage.getPublicUrl(objectKey),
    };
  }

  @Get('tenants/:tenantId/products/:fileName')
  async serve(
    @Param('tenantId') tenantId: string,
    @Param('fileName') fileName: string,
    @Res() response: Response,
  ) {
    if (!isValidProductImagePath(tenantId, fileName)) {
      throw DomainError.notFound('Image not found.');
    }
    const objectKey = `tenants/${tenantId}/products/${fileName}`;
    const stored = await this.localStorage.readObject(objectKey);
    if (!stored) {
      throw DomainError.notFound('Image not found.');
    }

    response.setHeader('Content-Type', stored.contentType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.send(stored.data);
  }
}
