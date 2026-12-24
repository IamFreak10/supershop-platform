import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const schema = z.object({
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
