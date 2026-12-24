import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';

async function bootstrap(): Promise<void> {
  const port = Number(process.env.API_PORT ?? 3000);
  const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:3001';
  if (!Number.isInteger(port) || port <= 0) throw new Error('API_PORT must be a positive integer.');
  const app = await NestFactory.create(AppModule);
  app.use(requestIdMiddleware);
  app.enableCors({ origin: corsOrigin });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(port);
}

void bootstrap();
