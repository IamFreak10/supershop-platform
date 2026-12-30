import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    CORS_ORIGIN: z.string().min(1),
    SESSION_TTL_HOURS: z.coerce.number().int().positive().max(720).default(24),
    REFRESH_TTL_DAYS: z.coerce.number().int().positive().max(90).default(30),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === 'true')),
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    MEDIA_BASE_URL: z.string().url().optional(),
    MEDIA_LOCAL_DIR: z.string().min(1).optional(),
    MEDIA_SIGNING_SECRET: z.string().min(16).optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_ENDPOINT: z.string().url().optional(),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    MEDIA_PUBLIC_BASE_URL: z.string().url().optional(),
    OTP_DRIVER: z.enum(['noop', 'webhook']).default('noop'),
    SMS_WEBHOOK_URL: z.string().url().optional(),
    SMS_WEBHOOK_TOKEN: z.string().min(1).optional(),
    SMS_FROM: z.string().min(1).max(32).optional(),
    PUSH_DRIVER: z.enum(['noop', 'expo']).default('noop'),
    EXPO_ACCESS_TOKEN: z.string().min(1).optional(),
    SSLCOMMERZ_DRIVER: z.enum(['disabled', 'sandbox']).default('disabled'),
    SSLCOMMERZ_STORE_ID: z.string().min(1).optional(),
    SSLCOMMERZ_STORE_PASSWORD: z.string().min(1).optional(),
    SSLCOMMERZ_CALLBACK_BASE_URL: z.string().url().optional(),
    SSLCOMMERZ_RETURN_URL: z.string().url().default('http://localhost:3001'),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of [
        'S3_BUCKET',
        'S3_REGION',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
        'MEDIA_PUBLIC_BASE_URL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when STORAGE_DRIVER=s3.`,
          });
        }
      }
    }
    if (env.OTP_DRIVER === 'webhook' && !env.SMS_WEBHOOK_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMS_WEBHOOK_URL'],
        message: 'SMS_WEBHOOK_URL is required when OTP_DRIVER=webhook.',
      });
    }
    if (env.NODE_ENV === 'production' && env.STORAGE_DRIVER === 'local') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STORAGE_DRIVER'],
        message: 'STORAGE_DRIVER must be "s3" in production.',
      });
    }
    if (env.NODE_ENV === 'production' && env.SSLCOMMERZ_DRIVER !== 'disabled') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SSLCOMMERZ_DRIVER'],
        message: 'SSLCommerz sandbox payments must remain disabled in production.',
      });
    }
    if (env.SSLCOMMERZ_DRIVER === 'sandbox') {
      for (const key of [
        'SSLCOMMERZ_STORE_ID',
        'SSLCOMMERZ_STORE_PASSWORD',
        'SSLCOMMERZ_CALLBACK_BASE_URL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when SSLCOMMERZ_DRIVER=sandbox.`,
          });
        }
      }
      if (
        env.SSLCOMMERZ_CALLBACK_BASE_URL &&
        new URL(env.SSLCOMMERZ_CALLBACK_BASE_URL).protocol !== 'https:'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SSLCOMMERZ_CALLBACK_BASE_URL'],
          message: 'SSLCommerz callback base URL must use HTTPS.',
        });
      }
    }
  });

export type AppEnvironment = z.infer<typeof schema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): AppEnvironment {
  return schema.parse(environment);
}

export function parseCorsOrigins(raw: string): string[] {
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  for (const origin of origins) {
    z.string().url().parse(origin);
  }
  return origins;
}

/**
 * Minimal zero-dependency .env loader for local development and tests.
 * Existing process.env variables always take precedence.
 */
export function loadLocalEnvFile(candidates: readonly string[] = ['.env', '../../.env']): void {
  if (process.env.NODE_ENV === 'production') {
    return;
  }
  for (const candidate of candidates) {
    const filePath = resolve(process.cwd(), candidate);
    if (!existsSync(filePath)) {
      continue;
    }
    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.length === 0 || line.startsWith('#')) {
        continue;
      }
      const separatorIndex = line.indexOf('=');
      if (separatorIndex <= 0) {
        continue;
      }
      const key = line.slice(0, separatorIndex).trim();
      let value = line.slice(separatorIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    return;
  }
}
