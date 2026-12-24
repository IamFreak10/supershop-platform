import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { uuidSchema } from '@supershop/contracts';
import { and, branches, eq, type DatabaseConnection } from '@supershop/database';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import { BRANCH_PARAM_KEY } from './access-control.decorators';

@Injectable()
export class BranchAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const paramName = this.reflector.getAllAndOverride<string | undefined>(BRANCH_PARAM_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!paramName) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const tenantContext = request.tenantContext;
    if (!tenantContext) {
      throw DomainError.forbidden();
    }

    const rawBranchId = request.params[paramName];
    const parsed = uuidSchema.safeParse(rawBranchId);
    if (!parsed.success) {
      throw DomainError.notFound('Branch not found.');
    }
    const branchId = parsed.data;

    // Verify branch belongs to the server-resolved tenant (404 avoids cross-tenant enumeration).
    const [branch] = await this.dbConn.db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, tenantContext.tenantId)));

    if (!branch) {
      throw DomainError.notFound('Branch not found.');
    }

    if (tenantContext.hasTenantWideBranchAccess) {
      return true;
    }

    if (!tenantContext.assignedBranchIds.has(branchId)) {
      throw DomainError.forbidden('You are not assigned to this branch.');
    }

    return true;
  }
}
