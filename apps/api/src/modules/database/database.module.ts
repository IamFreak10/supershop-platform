import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { createDatabase, type DatabaseConnection } from '@supershop/database';
import Redis from 'ioredis';
import { APP_ENV } from '../config/config.module';

export const DATABASE_CONNECTION = Symbol('DATABASE_CONNECTION');
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_CONNECTION,
      inject: [APP_ENV],
      useFactory: (env: AppEnvironment): DatabaseConnection => createDatabase(env.DATABASE_URL),
    },
    {
      provide: REDIS_CLIENT,
      inject: [APP_ENV],
      useFactory: (env: AppEnvironment): Redis =>
        new Redis(env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 3_000,
        }),
    },
  ],
  exports: [DATABASE_CONNECTION, REDIS_CLIENT],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await this.dbConn.pool.end();
    if (this.redis.status !== 'end') {
      this.redis.disconnect();
    }
  }
}
