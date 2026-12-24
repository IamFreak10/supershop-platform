import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORS_ORIGIN: z.string().url(),
});

export type AppEnvironment = z.infer<typeof schema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): AppEnvironment {
  return schema.parse(environment);
}
