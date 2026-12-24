import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { REQUIRED_PERMISSION_KEY } from './access-control.decorators';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermission = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermission) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const tenantContext = request.tenantContext;
    if (!tenantContext) {
      throw DomainError.forbidden();
    }

    if (!tenantContext.permissions.has(requiredPermission)) {
      throw DomainError.forbidden(`Missing required permission: ${requiredPermission}.`);
    }

    return true;
  }
}
