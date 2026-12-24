import { Inject, Injectable } from '@nestjs/common';
import type { CreateBranchRequest, UpdateBranchRequest } from '@supershop/contracts';
import {
  and,
  asc,
  branches,
  eq,
  inArray,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { TenantContext } from '../tenancy/tenancy.types';

@Injectable()
export class BranchesService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
  ) {}

  async listBranches(ctx: TenantContext) {
    if (ctx.hasTenantWideBranchAccess) {
      return this.dbConn.db
        .select()
        .from(branches)
        .where(eq(branches.tenantId, ctx.tenantId))
        .orderBy(asc(branches.code));
    }

    const assignedIds = [...ctx.assignedBranchIds];
    if (assignedIds.length === 0) {
      return [];
    }

    return this.dbConn.db
      .select()
      .from(branches)
      .where(and(eq(branches.tenantId, ctx.tenantId), inArray(branches.id, assignedIds)))
      .orderBy(asc(branches.code));
  }

  async getBranch(ctx: TenantContext, branchId: string) {
    const [branch] = await this.dbConn.db
      .select()
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, ctx.tenantId)));

    if (!branch) {
      throw DomainError.notFound('Branch not found.');
    }
    return branch;
  }

  async createBranch(ctx: TenantContext, input: CreateBranchRequest, ipAddress?: string) {
    return this.dbConn.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.tenantId, ctx.tenantId), eq(branches.code, input.code)));

      if (existing) {
        throw DomainError.conflict(`Branch code ${input.code} already exists in this tenant.`);
      }

      const [created] = await tx
        .insert(branches)
        .values({
          tenantId: ctx.tenantId,
          name: input.name,
          code: input.code,
          address: input.address,
          phone: input.phone ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          isActive: input.isActive ?? true,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to insert branch.');
      }

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'branch.created',
          entityType: 'branch',
          entityId: created.id,
          afterData: { name: created.name, code: created.code, isActive: created.isActive },
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return created;
    });
  }

  async updateBranch(
    ctx: TenantContext,
    branchId: string,
    input: UpdateBranchRequest,
    ipAddress?: string,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, branchId), eq(branches.tenantId, ctx.tenantId)));

      if (!before) {
        throw DomainError.notFound('Branch not found.');
      }

      const [updated] = await tx
        .update(branches)
        .set({
          name: input.name ?? before.name,
          address: input.address ?? before.address,
          phone: input.phone !== undefined ? input.phone : before.phone,
          latitude: input.latitude !== undefined ? input.latitude : before.latitude,
          longitude: input.longitude !== undefined ? input.longitude : before.longitude,
          isActive: input.isActive ?? before.isActive,
          updatedAt: new Date(),
        })
        .where(and(eq(branches.id, branchId), eq(branches.tenantId, ctx.tenantId)))
        .returning();

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'branch.updated',
          entityType: 'branch',
          entityId: branchId,
          beforeData: {
            name: before.name,
            address: before.address,
            isActive: before.isActive,
          },
          afterData: updated
            ? {
                name: updated.name,
                address: updated.address,
                isActive: updated.isActive,
              }
            : null,
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return updated;
    });
  }
}
