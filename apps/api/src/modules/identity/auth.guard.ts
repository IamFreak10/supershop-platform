import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ACCESS_COOKIE_NAME, extractBearerToken, parseCookies } from '../../common/http/cookies';
import { AUTH_PROVIDER, type AuthProvider } from './auth-provider.interface';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const cookies = parseCookies(request.headers.cookie);
    const token = extractBearerToken(request) ?? cookies[ACCESS_COOKIE_NAME];

    if (!token) {
      throw DomainError.unauthorized('Authentication required.');
    }

    const session = await this.authProvider.validateAccessToken(token);
    if (!session) {
      throw DomainError.unauthorized('Invalid or expired session.');
    }

    request.authSession = session;
    return true;
  }
}
