import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';

@Controller('health')
export class AppController {
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  ready(): { status: 'ok' } {
    // Dependency probes are added with the database/queue slice.
    if (process.env.NODE_ENV === 'test-unready') throw new ServiceUnavailableException();
    return { status: 'ok' };
  }
}
