import { Inject, Injectable } from '@nestjs/common';
import type { CreateStaffRequest, UpdateStaffRequest } from '@supershop/contracts';
import {
  and,
  asc,
  branches,
  branchMembers,
  eq,
  inArray,
  isNull,
  memberRoles,
  roles,
  tenantMembers,
  users,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import { hashPassword } from '../identity/password.util';
import type { TenantContext } from '../tenancy/tenancy.types';

export interface StaffMemberView {
  id: string;
  userId: string;
  email: string | null;
  phone: string | null;
  displayName: string;
  status: string;
  roles: string[];
  branchIds: string[];
  createdAt: Date;
}

@Injectable()
export class StaffService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
  ) {}

  async listStaff(ctx: TenantContext): Promise<StaffMemberView[]> {
    const members = await this.dbConn.db
      .select({
        id: tenantMembers.id,
        userId: users.id,
        email: users.email,
        phone: users.phone,
        displayName: users.displayName,
        status: tenantMembers.status,
        createdAt: tenantMembers.createdAt,
      })
      .from(tenantMembers)
      .innerJoin(users, eq(tenantMembers.userId, users.id))
      .where(eq(tenantMembers.tenantId, ctx.tenantId))
      .orderBy(asc(users.displayName));

    if (members.length === 0) {
      return [];
    }

    const memberIds = members.map((member) => member.id);

    const roleRows = await this.dbConn.db
      .select({
        tenantMemberId: memberRoles.tenantMemberId,
        roleKey: roles.key,
      })
      .from(memberRoles)
      .innerJoin(roles, eq(memberRoles.roleId, roles.id))
      .where(
        and(eq(memberRoles.tenantId, ctx.tenantId), inArray(memberRoles.tenantMemberId, memberIds)),
      );

    const branchRows = await this.dbConn.db
      .select({
        tenantMemberId: branchMembers.tenantMemberId,
        branchId: branchMembers.branchId,
      })
      .from(branchMembers)
      .where(
        and(
          eq(branchMembers.tenantId, ctx.tenantId),
          eq(branchMembers.status, 'active'),
          inArray(branchMembers.tenantMemberId, memberIds),
        ),
      );

    return members.map((member) => ({
      ...member,
      roles: roleRows
        .filter((row) => row.tenantMemberId === member.id)
        .map((row) => row.roleKey)
        .sort(),
      branchIds: branchRows
        .filter((row) => row.tenantMemberId === member.id)
        .map((row) => row.branchId),
    }));
  }

  async createStaff(
    ctx: TenantContext,
    input: CreateStaffRequest,
    ipAddress?: string,
  ): Promise<StaffMemberView> {
    return this.dbConn.db.transaction(async (tx) => {
      const uniqueBranchIds = [...new Set(input.branchIds)];
      await this.assertBranchesBelongToTenant(
        tx as unknown as Database,
        ctx.tenantId,
        uniqueBranchIds,
      );

      const [role] = await tx
        .select({ id: roles.id, key: roles.key })
        .from(roles)
        .where(and(eq(roles.key, input.role), isNull(roles.tenantId)));
      if (!role) {
        throw DomainError.badRequest(`Unknown role: ${input.role}`);
      }

      const [existingUser] = await tx
        .select({
          id: users.id,
          email: users.email,
          phone: users.phone,
          displayName: users.displayName,
        })
        .from(users)
        .where(eq(users.email, input.email));

      let userRecord = existingUser;
      if (!userRecord) {
        const passwordHash = input.password ? await hashPassword(input.password) : null;
        const [createdUser] = await tx
          .insert(users)
          .values({
            email: input.email,
            phone: input.phone ?? null,
            displayName: input.displayName,
            passwordHash,
            authProvider: 'local',
            isActive: true,
          })
          .returning({
            id: users.id,
            email: users.email,
            phone: users.phone,
            displayName: users.displayName,
          });
        if (!createdUser) {
          throw new Error('Failed to create staff user.');
        }
        userRecord = createdUser;
      }

      const [existingMembership] = await tx
        .select({ id: tenantMembers.id })
        .from(tenantMembers)
        .where(
          and(eq(tenantMembers.tenantId, ctx.tenantId), eq(tenantMembers.userId, userRecord.id)),
        );
      if (existingMembership) {
        throw DomainError.conflict('This user is already a member of this tenant.');
      }

      const [member] = await tx
        .insert(tenantMembers)
        .values({
          tenantId: ctx.tenantId,
          userId: userRecord.id,
          status: 'active',
        })
        .returning();
      if (!member) {
        throw new Error('Failed to create tenant member.');
      }

      await tx.insert(memberRoles).values({
        tenantId: ctx.tenantId,
        tenantMemberId: member.id,
        roleId: role.id,
      });

      for (const branchId of uniqueBranchIds) {
        await tx.insert(branchMembers).values({
          tenantId: ctx.tenantId,
          branchId,
          tenantMemberId: member.id,
          status: 'active',
        });
      }

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'staff.created',
          entityType: 'tenant_member',
          entityId: member.id,
          afterData: {
            email: userRecord.email,
            role: role.key,
            branchIds: uniqueBranchIds,
          },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return {
        id: member.id,
        userId: userRecord.id,
        email: userRecord.email,
        phone: userRecord.phone,
        displayName: userRecord.displayName,
        status: member.status,
        roles: [role.key],
        branchIds: uniqueBranchIds,
        createdAt: member.createdAt,
      };
    });
  }

  async updateStaff(
    ctx: TenantContext,
    memberId: string,
    input: UpdateStaffRequest,
    ipAddress?: string,
  ): Promise<StaffMemberView> {
    return this.dbConn.db.transaction(async (tx) => {
      const [member] = await tx
        .select({
          id: tenantMembers.id,
          userId: tenantMembers.userId,
          status: tenantMembers.status,
          createdAt: tenantMembers.createdAt,
          email: users.email,
          phone: users.phone,
          displayName: users.displayName,
        })
        .from(tenantMembers)
        .innerJoin(users, eq(tenantMembers.userId, users.id))
        .where(and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, ctx.tenantId)));

      if (!member) {
        throw DomainError.notFound('Staff member not found.');
      }

      let nextStatus = member.status;
      if (input.status && input.status !== member.status) {
        await tx
          .update(tenantMembers)
          .set({ status: input.status, updatedAt: new Date() })
          .where(and(eq(tenantMembers.id, memberId), eq(tenantMembers.tenantId, ctx.tenantId)));
        nextStatus = input.status;
      }

      if (input.role) {
        const [role] = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(and(eq(roles.key, input.role), isNull(roles.tenantId)));
        if (!role) {
          throw DomainError.badRequest(`Unknown role: ${input.role}`);
        }
        await tx
          .delete(memberRoles)
          .where(
            and(eq(memberRoles.tenantId, ctx.tenantId), eq(memberRoles.tenantMemberId, memberId)),
          );
        await tx.insert(memberRoles).values({
          tenantId: ctx.tenantId,
          tenantMemberId: memberId,
          roleId: role.id,
        });
      }

      if (input.branchIds !== undefined) {
        const uniqueBranchIds = [...new Set(input.branchIds)];
        await this.assertBranchesBelongToTenant(
          tx as unknown as Database,
          ctx.tenantId,
          uniqueBranchIds,
        );
        await tx
          .delete(branchMembers)
          .where(
            and(
              eq(branchMembers.tenantId, ctx.tenantId),
              eq(branchMembers.tenantMemberId, memberId),
            ),
          );
        for (const branchId of uniqueBranchIds) {
          await tx.insert(branchMembers).values({
            tenantId: ctx.tenantId,
            branchId,
            tenantMemberId: memberId,
            status: 'active',
          });
        }
      }

      const roleRows = await tx
        .select({ roleKey: roles.key })
        .from(memberRoles)
        .innerJoin(roles, eq(memberRoles.roleId, roles.id))
        .where(
          and(eq(memberRoles.tenantId, ctx.tenantId), eq(memberRoles.tenantMemberId, memberId)),
        );

      const branchRows = await tx
        .select({ branchId: branchMembers.branchId })
        .from(branchMembers)
        .where(
          and(
            eq(branchMembers.tenantId, ctx.tenantId),
            eq(branchMembers.tenantMemberId, memberId),
            eq(branchMembers.status, 'active'),
          ),
        );

      const updatedView: StaffMemberView = {
        id: member.id,
        userId: member.userId,
        email: member.email,
        phone: member.phone,
        displayName: member.displayName,
        status: nextStatus,
        roles: roleRows.map((row) => row.roleKey).sort(),
        branchIds: branchRows.map((row) => row.branchId),
        createdAt: member.createdAt,
      };

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'staff.updated',
          entityType: 'tenant_member',
          entityId: memberId,
          beforeData: { status: member.status },
          afterData: {
            status: updatedView.status,
            roles: updatedView.roles,
            branchIds: updatedView.branchIds,
          },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return updatedView;
    });
  }

  private async assertBranchesBelongToTenant(
    db: Database,
    tenantId: string,
    branchIds: string[],
  ): Promise<void> {
    if (branchIds.length === 0) {
      return;
    }
    const found = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), inArray(branches.id, branchIds)));

    if (found.length !== branchIds.length) {
      throw DomainError.badRequest('One or more branch IDs do not belong to this tenant.');
    }
  }
}
