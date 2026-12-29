import { Global, Module } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { APP_ENV } from '../config/config.module';
import { AUTH_PROVIDER } from './auth-provider.interface';
import { AuthGuard } from './auth.guard';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthProvider } from './local-auth.provider';
import { NoopOtpSender, OTP_SENDER, OtpService, type OtpSender } from './otp.service';
import { WebhookOtpSender } from './webhook-otp.sender';

@Global()
@Module({
  controllers: [IdentityController],
  providers: [
    LocalAuthProvider,
    {
      provide: AUTH_PROVIDER,
      useExisting: LocalAuthProvider,
    },
    NoopOtpSender,
    {
      provide: OTP_SENDER,
      inject: [APP_ENV, NoopOtpSender],
      useFactory: (env: AppEnvironment, noopSender: NoopOtpSender): OtpSender => {
        if (env.OTP_DRIVER === 'webhook') {
          if (!env.SMS_WEBHOOK_URL) {
            throw new Error('SMS_WEBHOOK_URL is required when OTP_DRIVER=webhook.');
          }
          return new WebhookOtpSender({
            webhookUrl: env.SMS_WEBHOOK_URL,
            token: env.SMS_WEBHOOK_TOKEN,
            sender: env.SMS_FROM,
          });
        }
        return noopSender;
      },
    },
    OtpService,
    IdentityService,
    AuthGuard,
  ],
  exports: [AUTH_PROVIDER, OTP_SENDER, OtpService, IdentityService, AuthGuard],
})
export class IdentityModule {}
