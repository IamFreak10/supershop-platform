import { Module } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { APP_ENV } from '../config/config.module';
import { IdentityModule } from '../identity/identity.module';
import { ExpoPushAdapter } from './expo-push.adapter';
import { NoopPushAdapter } from './noop-push.adapter';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PUSH_ADAPTER, type PushAdapter } from './push-adapter.interface';

@Module({
  imports: [IdentityModule],
  controllers: [NotificationsController],
  providers: [
    NoopPushAdapter,
    {
      provide: PUSH_ADAPTER,
      inject: [APP_ENV, NoopPushAdapter],
      useFactory: (env: AppEnvironment, noopAdapter: NoopPushAdapter): PushAdapter =>
        env.PUSH_DRIVER === 'expo'
          ? new ExpoPushAdapter({ accessToken: env.EXPO_ACCESS_TOKEN })
          : noopAdapter,
    },
    NotificationsService,
  ],
  exports: [NotificationsService, PUSH_ADAPTER],
})
export class NotificationsModule {}
