import { Inject, Injectable } from '@nestjs/common';
import type { LoginRequest, RefreshRequest, RegisterRequest } from '@supershop/contracts';
import {
  and,
  branches,
  branchMembers,
  eq,
  inArray,
  memberRoles,
  permissions,
  rolePermissions,
  roles,
  tenantMembers,
  tenants,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import {
  AUTH_PROVIDER,
  type AuthProvider,
  type AuthenticatedUser,
  type IssuedAuthTokens,
} from './auth-provider.interface';

export interface MembershipSummary {
  tenantMemberId: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: string;
  memberStatus: string;
  roles: string[];
  permissions: string[];
  assignedBranchIds: string[];
}

@Injectable()
export class IdentityService {
  constructor(
    @Inject(AUTH_PROVIDER) private readonly authProvider: AuthProvider,
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
  ) {}

  register(input: RegisterRequest): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    return this.authProvider.register(input);
  }

  login(input: LoginRequest): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    return this.authProvider.login(input);
  }

  refresh(
    body: RefreshRequest,
    cookieRefreshToken?: string,
  ): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const token = body.refreshToken ?? cookieRefreshToken;
    if (!token) {
      throw DomainError.unauthorized('Refresh token is required.');
    }
    return this.authProvider.refresh(token);
  }

  logout(accessToken?: string, refreshToken?: string): Promise<void> {
    return this.authProvider.logout(accessToken, refreshToken);
  }

  async getMe(user: AuthenticatedUser): Promise<{
    user: AuthenticatedUser;
    memberships: MembershipSummary[];
  }> {
    const memberRows = await this.dbConn.db
      .select({
        tenantMemberId: tenantMembers.id,
        tenantId: tenants.id,
        tenantName: tenants.name,
        tenantSlug: tenants.slug,
        tenantStatus: tenants.status,
        memberStatus: tenantMembers.status,
      })
      .from(tenantMembers)
      .innerJoin(tenants, eq(tenantMembers.tenantId, tenants.id))
      .where(and(eq(tenantMembers.userId, user.id), eq(tenantMembers.status, 'active')));

    if (memberRows.length === 0) {
      return { user, memberships: [] };
    }

    const memberIds = memberRows.map((row) => row.tenantMemberId);

    const roleRows = await this.dbConn.db
      .select({
        tenantMemberId: memberRoles.tenantMemberId,
        roleKey: roles.key,
        permissionKey: permissions.key,
      })
      .from(memberRoles)
      .innerJoin(roles, eq(memberRoles.roleId, roles.id))
      .leftJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
      .leftJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(inArray(memberRoles.tenantMemberId, memberIds));

    const branchRows = await this.dbConn.db
      .select({
        tenantMemberId: branchMembers.tenantMemberId,
        branchId: branchMembers.branchId,
      })
      .from(branchMembers)
      .innerJoin(branches, eq(branchMembers.branchId, branches.id))
      .where(
        and(
          inArray(branchMembers.tenantMemberId, memberIds),
          eq(branchMembers.status, 'active'),
          eq(branches.isActive, true),
        ),
      );

    const memberships: MembershipSummary[] = memberRows.map((member) => {
      const roleSet = new Set<string>();
      const permissionSet = new Set<string>();
      for (const rr of roleRows) {
        if (rr.tenantMemberId !== member.tenantMemberId) continue;
        roleSet.add(rr.roleKey);
        if (rr.permissionKey) {
          permissionSet.add(rr.permissionKey);
        }
      }
      const assignedBranchIds = branchRows
        .filter((br) => br.tenantMemberId === member.tenantMemberId)
        .map((br) => br.branchId);

      return {
        ...member,
        roles: [...roleSet].sort(),
        permissions: [...permissionSet].sort(),
        assignedBranchIds,
      };
    });

    return { user, memberships };
  }
}
