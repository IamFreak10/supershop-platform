import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import type { DatabaseConnection } from '@supershop/database';
import type Redis from 'ioredis';
import { DATABASE_CONNECTION, REDIS_CLIENT } from './modules/database/database.module';

@Controller('health')
export class AppController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; dependencies: { postgres: 'up'; redis: 'up' } }> {
    try {
      await this.dbConn.pool.query('SELECT 1');
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      if (pong !== 'PONG') {
        throw new Error('Unexpected Redis PING response.');
      }
    } catch {
      throw new ServiceUnavailableException('Dependencies are not ready.');
    }

    return {
      status: 'ok',
      dependencies: {
        postgres: 'up',
        redis: 'up',
      },
    };
  }
}
