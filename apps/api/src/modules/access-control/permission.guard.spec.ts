import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '../../common/errors/domain-error';
import type { TenantContext } from '../tenancy/tenancy.types';
import { PermissionGuard } from './permission.guard';

function makeContext(tenantContext?: TenantContext): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ tenantContext }),
    }),
  } as unknown as ExecutionContext;
}

describe('PermissionGuard', () => {
  it('allows access when tenant context contains the required permission', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue('branch.manage'),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);
    const ctx: TenantContext = {
      tenantId: 't1',
      tenantSlug: 'demo',
      tenantName: 'Demo',
      tenantStatus: 'active',
      tenantMemberId: 'm1',
      userId: 'u1',
      roles: new Set(['owner']),
      permissions: new Set(['branch.manage']),
      assignedBranchIds: new Set(),
      hasTenantWideBranchAccess: true,
    };

    expect(guard.canActivate(makeContext(ctx))).toBe(true);
  });

  it('fails closed with 403 when permission or tenantContext is missing', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue('staff.manage'),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);

    expect(() => guard.canActivate(makeContext(undefined))).toThrow(DomainError);

    const sellerCtx: TenantContext = {
      tenantId: 't1',
      tenantSlug: 'demo',
      tenantName: 'Demo',
      tenantStatus: 'active',
      tenantMemberId: 'm2',
      userId: 'u2',
      roles: new Set(['seller']),
      permissions: new Set(['branch.read']),
      assignedBranchIds: new Set(['b1']),
      hasTenantWideBranchAccess: false,
    };

    try {
      guard.canActivate(makeContext(sellerCtx));
      throw new Error('Expected PermissionGuard to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).statusCode).toBe(403);
    }
  });
});
