import { Global, Module } from '@nestjs/common';
import { AUTH_PROVIDER } from './auth-provider.interface';
import { AuthGuard } from './auth.guard';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import { LocalAuthProvider } from './local-auth.provider';

@Global()
@Module({
  controllers: [IdentityController],
  providers: [
    LocalAuthProvider,
    {
      provide: AUTH_PROVIDER,
      useExisting: LocalAuthProvider,
    },
    IdentityService,
    AuthGuard,
  ],
  exports: [AUTH_PROVIDER, IdentityService, AuthGuard],
})
export class IdentityModule {}
