import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateTenantOnboardingRequest,
  PublicBranch,
  PublicStore,
  UpdateTenantRequest,
} from '@supershop/contracts';
import {
  and,
  asc,
  branches,
  branchMembers,
  eq,
  inArray,
  memberRoles,
  permissions,
  rolePermissions,
  roles,
  subscriptionPlans,
  tenantSubscriptions,
  tenantMembers,
  tenants,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { TenantContext } from './tenancy.types';

@Injectable()
export class TenancyService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
  ) {}

  async listPublicStores(): Promise<PublicStore[]> {
    return this.dbConn.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        logoUrl: tenants.logoUrl,
        primaryColor: tenants.primaryColor,
        secondaryColor: tenants.secondaryColor,
        timezone: tenants.timezone,
      })
      .from(tenants)
      .where(inArray(tenants.status, ['active', 'trial']))
      .orderBy(asc(tenants.name));
  }

  async getPublicStoreBySlug(slug: string): Promise<PublicStore> {
    const [store] = await this.dbConn.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        logoUrl: tenants.logoUrl,
        primaryColor: tenants.primaryColor,
        secondaryColor: tenants.secondaryColor,
        timezone: tenants.timezone,
      })
      .from(tenants)
      .where(and(eq(tenants.slug, slug), inArray(tenants.status, ['active', 'trial'])));

    if (!store) {
      throw DomainError.notFound('Store not found.');
    }
    return store;
  }

  async listPublicBranchesBySlug(slug: string): Promise<PublicBranch[]> {
    const store = await this.getPublicStoreBySlug(slug);
    return this.dbConn.db
      .select({
        id: branches.id,
        name: branches.name,
        code: branches.code,
        address: branches.address,
        phone: branches.phone,
        latitude: branches.latitude,
        longitude: branches.longitude,
      })
      .from(branches)
      .where(and(eq(branches.tenantId, store.id), eq(branches.isActive, true)))
      .orderBy(asc(branches.name));
  }

  async resolveTenantContextForUser(
    userId: string,
    requestedTenantSlug?: string,
  ): Promise<TenantContext> {
    const conditions = [
      eq(tenantMembers.userId, userId),
      eq(tenantMembers.status, 'active'),
      inArray(tenants.status, ['active', 'trial']),
    ];
    if (requestedTenantSlug) {
      conditions.push(eq(tenants.slug, requestedTenantSlug));
    }

    const memberships = await this.dbConn.db
      .select({
        tenantMemberId: tenantMembers.id,
        tenantId: tenants.id,
        tenantSlug: tenants.slug,
        tenantName: tenants.name,
        tenantStatus: tenants.status,
      })
      .from(tenantMembers)
      .innerJoin(tenants, eq(tenantMembers.tenantId, tenants.id))
      .where(and(...conditions));

    if (memberships.length === 0) {
      throw DomainError.forbidden('No active tenant membership found for this request.');
    }
    if (memberships.length > 1) {
      throw DomainError.tenantSelectionRequired();
    }

    const membership = memberships[0];
    if (!membership) {
      throw DomainError.forbidden('No active tenant membership found for this request.');
    }

    const roleRows = await this.dbConn.db
      .select({
        roleKey: roles.key,
        permissionKey: permissions.key,
      })
      .from(memberRoles)
      .innerJoin(roles, eq(memberRoles.roleId, roles.id))
      .leftJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
      .leftJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(
        and(
          eq(memberRoles.tenantId, membership.tenantId),
          eq(memberRoles.tenantMemberId, membership.tenantMemberId),
        ),
      );

    const roleSet = new Set<string>();
    const permissionSet = new Set<string>();
    for (const row of roleRows) {
      roleSet.add(row.roleKey);
      if (row.permissionKey) {
        permissionSet.add(row.permissionKey);
      }
    }

    const hasTenantWideBranchAccess = roleSet.has('owner');

    const assignedBranchRows = await this.dbConn.db
      .select({ branchId: branchMembers.branchId })
      .from(branchMembers)
      .where(
        and(
          eq(branchMembers.tenantId, membership.tenantId),
          eq(branchMembers.tenantMemberId, membership.tenantMemberId),
          eq(branchMembers.status, 'active'),
        ),
      );

    return {
      tenantId: membership.tenantId,
      tenantSlug: membership.tenantSlug,
      tenantName: membership.tenantName,
      tenantStatus: membership.tenantStatus,
      tenantMemberId: membership.tenantMemberId,
      userId,
      roles: roleSet,
      permissions: permissionSet,
      assignedBranchIds: new Set(assignedBranchRows.map((row) => row.branchId)),
      hasTenantWideBranchAccess,
    };
  }

  async getMerchantTenant(ctx: TenantContext) {
    const [tenant] = await this.dbConn.db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        status: tenants.status,
        logoUrl: tenants.logoUrl,
        primaryColor: tenants.primaryColor,
        secondaryColor: tenants.secondaryColor,
        timezone: tenants.timezone,
        createdAt: tenants.createdAt,
        updatedAt: tenants.updatedAt,
      })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId));

    if (!tenant) {
      throw DomainError.notFound('Tenant not found.');
    }
    return tenant;
  }

  async onboardTenant(userId: string, input: CreateTenantOnboardingRequest, ipAddress?: string) {
    const [slugOwner] = await this.dbConn.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, input.tenantSlug));
    if (slugOwner) {
      throw DomainError.conflict('A store with this slug already exists.');
    }

    const [ownerRole] = await this.dbConn.db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.key, 'owner'), eq(roles.isSystem, true)));
    if (!ownerRole) {
      throw new Error('System owner role is not initialized.');
    }

    const [plan] = await this.dbConn.db
      .select()
      .from(subscriptionPlans)
      .where(and(eq(subscriptionPlans.key, 'starter'), eq(subscriptionPlans.isActive, true)));
    if (!plan) {
      throw new Error('Starter subscription plan is not initialized.');
    }

    const result = await this.dbConn.db.transaction(async (tx) => {
      const [tenant] = await tx
        .insert(tenants)
        .values({
          name: input.tenantName,
          slug: input.tenantSlug,
          status: 'trial',
          timezone: input.timezone,
        })
        .returning();
      if (!tenant) throw new Error('Failed to create tenant.');

      const [member] = await tx
        .insert(tenantMembers)
        .values({ tenantId: tenant.id, userId, status: 'active' })
        .returning();
      if (!member) throw new Error('Failed to create tenant membership.');

      await tx.insert(memberRoles).values({
        tenantId: tenant.id,
        tenantMemberId: member.id,
        roleId: ownerRole.id,
      });

      const [branch] = await tx
        .insert(branches)
        .values({
          tenantId: tenant.id,
          name: input.branchName,
          code: input.branchCode,
          address: input.branchAddress,
          isActive: true,
        })
        .returning();
      if (!branch) throw new Error('Failed to create tenant branch.');

      await tx.insert(branchMembers).values({
        tenantId: tenant.id,
        branchId: branch.id,
        tenantMemberId: member.id,
        status: 'active',
      });

      const trialEndsAt = new Date();
      trialEndsAt.setUTCDate(trialEndsAt.getUTCDate() + 14);
      const [subscription] = await tx
        .insert(tenantSubscriptions)
        .values({
          tenantId: tenant.id,
          planId: plan.id,
          status: 'trial',
          trialEndsAt,
        })
        .returning();
      if (!subscription) throw new Error('Failed to create tenant subscription.');

      return { tenant, branch, subscription };
    });

    await this.auditService.record({
      tenantId: result.tenant.id,
      actorUserId: userId,
      action: 'tenant.onboarding.completed',
      entityType: 'tenant',
      entityId: result.tenant.id,
      afterData: {
        tenantSlug: result.tenant.slug,
        branchId: result.branch.id,
        planId: result.subscription.planId,
        subscriptionStatus: result.subscription.status,
      },
      ipAddress,
    });

    return {
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
        status: result.tenant.status,
        timezone: result.tenant.timezone,
      },
      branch: {
        id: result.branch.id,
        name: result.branch.name,
        code: result.branch.code,
      },
      subscription: {
        status: result.subscription.status,
        trialEndsAt: result.subscription.trialEndsAt,
        plan: {
          key: plan.key,
          name: plan.name,
          monthlyPrice: plan.monthlyPrice,
          currency: plan.currency,
          features: plan.features,
          limits: plan.limits,
        },
      },
    };
  }

  async getMerchantSubscription(ctx: TenantContext) {
    const [subscription] = await this.dbConn.db
      .select({
        id: tenantSubscriptions.id,
        status: tenantSubscriptions.status,
        trialEndsAt: tenantSubscriptions.trialEndsAt,
        currentPeriodEndsAt: tenantSubscriptions.currentPeriodEndsAt,
        canceledAt: tenantSubscriptions.canceledAt,
        planId: subscriptionPlans.id,
        planKey: subscriptionPlans.key,
        planName: subscriptionPlans.name,
        monthlyPrice: subscriptionPlans.monthlyPrice,
        currency: subscriptionPlans.currency,
        features: subscriptionPlans.features,
        limits: subscriptionPlans.limits,
      })
      .from(tenantSubscriptions)
      .innerJoin(subscriptionPlans, eq(tenantSubscriptions.planId, subscriptionPlans.id))
      .where(eq(tenantSubscriptions.tenantId, ctx.tenantId));

    if (!subscription) {
      throw DomainError.notFound('Subscription not found.');
    }
    return {
      id: subscription.id,
      status: subscription.status,
      trialEndsAt: subscription.trialEndsAt,
      currentPeriodEndsAt: subscription.currentPeriodEndsAt,
      canceledAt: subscription.canceledAt,
      plan: {
        id: subscription.planId,
        key: subscription.planKey,
        name: subscription.planName,
        monthlyPrice: subscription.monthlyPrice,
        currency: subscription.currency,
        features: subscription.features,
        limits: subscription.limits,
      },
    };
  }

  async updateMerchantTenant(ctx: TenantContext, input: UpdateTenantRequest, ipAddress?: string) {
    return this.dbConn.db.transaction(async (tx) => {
      const [before] = await tx
        .select({
          id: tenants.id,
          name: tenants.name,
          logoUrl: tenants.logoUrl,
          primaryColor: tenants.primaryColor,
          secondaryColor: tenants.secondaryColor,
          timezone: tenants.timezone,
        })
        .from(tenants)
        .where(eq(tenants.id, ctx.tenantId));

      if (!before) {
        throw DomainError.notFound('Tenant not found.');
      }

      const [updated] = await tx
        .update(tenants)
        .set({
          name: input.name ?? before.name,
          logoUrl: input.logoUrl !== undefined ? input.logoUrl : before.logoUrl,
          primaryColor: input.primaryColor ?? before.primaryColor,
          secondaryColor: input.secondaryColor ?? before.secondaryColor,
          timezone: input.timezone ?? before.timezone,
          updatedAt: new Date(),
        })
        .where(eq(tenants.id, ctx.tenantId))
        .returning({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          status: tenants.status,
          logoUrl: tenants.logoUrl,
          primaryColor: tenants.primaryColor,
          secondaryColor: tenants.secondaryColor,
          timezone: tenants.timezone,
          updatedAt: tenants.updatedAt,
        });

      await this.auditService.record(
        {
          tenantId: ctx.tenantId,
          actorUserId: ctx.userId,
          action: 'tenant.updated',
          entityType: 'tenant',
          entityId: ctx.tenantId,
          beforeData: before,
          afterData: updated ?? null,
          ipAddress: ipAddress ?? null,
        },
        tx as unknown as Database,
      );

      return updated;
    });
  }
}
