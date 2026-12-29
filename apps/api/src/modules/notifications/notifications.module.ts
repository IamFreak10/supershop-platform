import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { NoopPushAdapter } from './noop-push.adapter';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PUSH_ADAPTER } from './push-adapter.interface';

@Module({
  imports: [IdentityModule],
  controllers: [NotificationsController],
  providers: [
    NoopPushAdapter,
    {
      provide: PUSH_ADAPTER,
      useExisting: NoopPushAdapter,
    },
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
