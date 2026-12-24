import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { loadLocalEnvFile, parseCorsOrigins, parseEnvironment } from '@supershop/config';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { createRateLimitMiddleware } from './common/http/rate-limit.middleware';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';

async function bootstrap(): Promise<void> {
  loadLocalEnvFile();
  const env = parseEnvironment(process.env);
  const allowedOrigins = parseCorsOrigins(env.CORS_ORIGIN);

  const app = await NestFactory.create(AppModule);
  app.use(requestIdMiddleware);
  app.use(
    '/api/v1/auth',
    createRateLimitMiddleware({
      windowMs: 15 * 60 * 1000,
      maxRequests: env.NODE_ENV === 'production' ? 20 : 200,
    }),
  );
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin is not allowed by CORS policy.'));
    },
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(env.API_PORT);
}

void bootstrap();
