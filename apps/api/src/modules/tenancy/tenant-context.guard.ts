import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { TenancyService } from './tenancy.service';

@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(private readonly tenancyService: TenancyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.authSession) {
      throw DomainError.unauthorized();
    }

    // Tenant context is resolved strictly from authenticated memberships.
    // X-Tenant-Slug may only disambiguate among the caller's own active memberships.
    // Request body tenant_id / tenantId is NEVER trusted here.
    const slugHeader = request.header('x-tenant-slug');
    const normalizedSlug = slugHeader?.trim().toLowerCase() || undefined;

    request.tenantContext = await this.tenancyService.resolveTenantContextForUser(
      request.authSession.user.id,
      normalizedSlug,
    );
    return true;
  }
}
