import { Global, Module } from '@nestjs/common';
import { AUTH_PROVIDER } from './auth-provider.interface';
import { AuthGuard } from './auth.guard';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthProvider } from './local-auth.provider';
import { NoopOtpSender, OTP_SENDER, OtpService } from './otp.service';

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
      useExisting: NoopOtpSender,
    },
    OtpService,
    IdentityService,
    AuthGuard,
  ],
  exports: [AUTH_PROVIDER, OTP_SENDER, OtpService, IdentityService, AuthGuard],
})
export class IdentityModule {}
