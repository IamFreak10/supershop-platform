import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { loadLocalEnvFile } from '@supershop/config';
import {
  auditLogs,
  branches,
  branchMembers,
  carts,
  eq,
  inArray,
  idempotencyKeys,
  memberRoles,
  notifications,
  orders,
  pushDeviceTokens,
  savedLists,
  seedRbac,
  tenantMembers,
  tenants,
  users,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { requestIdMiddleware } from '../src/common/middleware/request-id.middleware';
import { DATABASE_CONNECTION } from '../src/modules/database/database.module';
import { hashPassword } from '../src/modules/identity/password.util';

describe('Phase 1 — Identity, Tenant, Branch and RBAC (integration)', () => {
  let app: INestApplication;
  let dbConn: DatabaseConnection;

  const runSuffix = randomUUID().slice(0, 8);
  const password = 'TestPassword!123';

  let tenantAId = '';
  let tenantASlug = '';
  let branchA1Id = '';
  let branchA2Id = '';

  let tenantBId = '';
  let tenantBSlug = '';
  let branchB1Id = '';
  let memberB1Id = '';

  let ownerAToken = '';
  let managerAToken = '';
  let sellerAToken = '';
  let ownerBToken = '';

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    loadLocalEnvFile();
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(requestIdMiddleware);
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    dbConn = app.get<DatabaseConnection>(DATABASE_CONNECTION);
    const roleIds = await seedRbac(dbConn.db);
    const passwordHash = await hashPassword(password);

    tenantASlug = `test-tenant-a-${runSuffix}`;
    tenantBSlug = `test-tenant-b-${runSuffix}`;

    const [tenantA] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Tenant A Shop', slug: tenantASlug, status: 'active' })
      .returning();
    const [tenantB] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Tenant B Shop', slug: tenantBSlug, status: 'active' })
      .returning();
    if (!tenantA || !tenantB) throw new Error('Failed to seed test tenants');

    tenantAId = tenantA.id;
    tenantBId = tenantB.id;
    createdTenantIds.push(tenantAId, tenantBId);

    const [bA1] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantAId, name: 'Branch A1', code: 'A1', address: 'Address A1' })
      .returning();
    const [bA2] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantAId, name: 'Branch A2', code: 'A2', address: 'Address A2' })
      .returning();
    const [bB1] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantBId, name: 'Branch B1', code: 'B1', address: 'Address B1' })
      .returning();
    if (!bA1 || !bA2 || !bB1) throw new Error('Failed to seed test branches');

    branchA1Id = bA1.id;
    branchA2Id = bA2.id;
    branchB1Id = bB1.id;

    const ownerAEmail = `owner-a-${runSuffix}@test.local`;
    const managerAEmail = `manager-a-${runSuffix}@test.local`;
    const sellerAEmail = `seller-a-${runSuffix}@test.local`;
    const ownerBEmail = `owner-b-${runSuffix}@test.local`;

    const insertedUsers = await dbConn.db
      .insert(users)
      .values([
        { email: ownerAEmail, displayName: 'Owner A', passwordHash },
        { email: managerAEmail, displayName: 'Manager A', passwordHash },
        { email: sellerAEmail, displayName: 'Seller A', passwordHash },
        { email: ownerBEmail, displayName: 'Owner B', passwordHash },
      ])
      .returning();
    const [uOwnerA, uManagerA, uSellerA, uOwnerB] = insertedUsers;
    if (!uOwnerA || !uManagerA || !uSellerA || !uOwnerB) {
      throw new Error('Failed to seed test users');
    }
    createdUserIds.push(uOwnerA.id, uManagerA.id, uSellerA.id, uOwnerB.id);

    const [mOwnerA] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: uOwnerA.id, status: 'active' })
      .returning();
    const [mManagerA] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: uManagerA.id, status: 'active' })
      .returning();
    const [mSellerA] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: uSellerA.id, status: 'active' })
      .returning();
    const [mOwnerB] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantBId, userId: uOwnerB.id, status: 'active' })
      .returning();
    if (!mOwnerA || !mManagerA || !mSellerA || !mOwnerB) {
      throw new Error('Failed to seed test members');
    }
    memberB1Id = mOwnerB.id;

    await dbConn.db.insert(memberRoles).values([
      { tenantId: tenantAId, tenantMemberId: mOwnerA.id, roleId: roleIds.owner },
      { tenantId: tenantAId, tenantMemberId: mManagerA.id, roleId: roleIds.manager },
      { tenantId: tenantAId, tenantMemberId: mSellerA.id, roleId: roleIds.seller },
      { tenantId: tenantBId, tenantMemberId: mOwnerB.id, roleId: roleIds.owner },
    ]);

    // Manager A and Seller A are assigned ONLY to Branch A1 (not A2)
    await dbConn.db.insert(branchMembers).values([
      { tenantId: tenantAId, branchId: branchA1Id, tenantMemberId: mManagerA.id, status: 'active' },
      { tenantId: tenantAId, branchId: branchA1Id, tenantMemberId: mSellerA.id, status: 'active' },
    ]);

    ownerAToken = await loginAs(ownerAEmail);
    managerAToken = await loginAs(managerAEmail);
    sellerAToken = await loginAs(sellerAEmail);
    ownerBToken = await loginAs(ownerBEmail);
  });

  afterAll(async () => {
    if (dbConn) {
      const db: Database = dbConn.db;
      // Clean up created staff users linked via POST /merchant/staff
      const extraMembers = await db
        .select({ userId: tenantMembers.userId })
        .from(tenantMembers)
        .where(inArray(tenantMembers.tenantId, createdTenantIds));
      const allUserIds = [...new Set([...createdUserIds, ...extraMembers.map((m) => m.userId)])];

      await db.delete(auditLogs).where(inArray(auditLogs.tenantId, createdTenantIds));
      await db.delete(branchMembers).where(inArray(branchMembers.tenantId, createdTenantIds));
      await db.delete(memberRoles).where(inArray(memberRoles.tenantId, createdTenantIds));
      await db.delete(notifications).where(inArray(notifications.tenantId, createdTenantIds));
      await db.delete(pushDeviceTokens).where(inArray(pushDeviceTokens.tenantId, createdTenantIds));
      await db.delete(idempotencyKeys).where(inArray(idempotencyKeys.tenantId, createdTenantIds));
      await db.delete(savedLists).where(inArray(savedLists.tenantId, createdTenantIds));
      await db.delete(orders).where(inArray(orders.tenantId, createdTenantIds));
      await db.delete(carts).where(inArray(carts.tenantId, createdTenantIds));
      await db.delete(branches).where(inArray(branches.tenantId, createdTenantIds));
      await db.delete(tenantMembers).where(inArray(tenantMembers.tenantId, createdTenantIds));
      await db.delete(tenants).where(inArray(tenants.id, createdTenantIds));
      if (allUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, allUserIds));
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('reports live and ready with real Postgres and Redis checks', async () => {
    const liveRes = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(liveRes.body).toEqual({ status: 'ok' });

    const readyRes = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(readyRes.body).toEqual({
      status: 'ok',
      dependencies: { postgres: 'up', redis: 'up' },
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/merchant/branches').expect(401);
  });

  it('supports login cookie flags, refresh rotation, and logout revocation', async () => {
    const email = `lifecycle-${runSuffix}@test.local`;
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, displayName: 'Lifecycle User' })
      .expect(201);

    createdUserIds.push(registerRes.body.user.id as string);
    const rawSetCookie: unknown = registerRes.headers['set-cookie'];
    const setCookies = Array.isArray(rawSetCookie)
      ? rawSetCookie.filter((v): v is string => typeof v === 'string')
      : typeof rawSetCookie === 'string'
        ? [rawSetCookie]
        : [];
    expect(
      setCookies.some((cookie) => cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax')),
    ).toBe(true);

    const oldAccess = registerRes.body.accessToken as string;
    const oldRefresh = registerRes.body.refreshToken as string;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldAccess}`)
      .expect(200);
    expect(meRes.body.user.email).toBe(email);
    expect(meRes.body.user.passwordHash).toBeUndefined();

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(200);
    const newAccess = refreshRes.body.accessToken as string;
    expect(newAccess).not.toBe(oldAccess);

    // Reusing rotated refresh token must fail
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(401);

    // Logout revokes the new access token
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${newAccess}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${newAccess}`)
      .expect(401);
  });

  it('prevents Tenant A user from reading or modifying Tenant B resources by ID guessing', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchB1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/merchant/branches/${branchB1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Hacked Name' })
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/merchant/staff/${memberB1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'suspended' })
      .expect(404);

    // Passing Tenant B slug header as Tenant A owner must be denied
    await request(app.getHttpServer())
      .get('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('X-Tenant-Slug', tenantBSlug)
      .expect(403);
  });

  it('prevents seller from performing manager-only or owner-only actions', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/merchant/staff')
      .set('Authorization', `Bearer ${sellerAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ name: 'Unauthorized Branch', code: 'UNAUTH', address: 'No Access' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/merchant/tenant')
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ name: 'Hacked Shop' })
      .expect(403);
  });

  it('restricts manager to assigned branches only', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${managerAToken}`)
      .expect(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].id).toBe(branchA1Id);

    // Assigned branch allowed
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${managerAToken}`)
      .expect(200);

    // Unassigned branch in same tenant denied
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${managerAToken}`)
      .expect(403);

    // Manager cannot create branches or manage staff
    await request(app.getHttpServer())
      .post('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${managerAToken}`)
      .send({ name: 'Mgr Branch', code: 'MGR', address: 'Not Allowed' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/merchant/staff')
      .set('Authorization', `Bearer ${managerAToken}`)
      .send({
        email: `nope-${runSuffix}@test.local`,
        displayName: 'Nope',
        role: 'seller',
        branchIds: [branchA1Id],
      })
      .expect(403);
  });

  it('allows owner to manage tenant branches and staff, ignoring request-body tenant_id', async () => {
    const createBranchRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        tenant_id: tenantBId,
        tenantId: tenantBId,
        name: 'Branch A3',
        code: 'A3',
        address: 'Address A3',
      })
      .expect(201);

    // Must be created inside Tenant A, NOT Tenant B
    expect(createBranchRes.body.tenantId).toBe(tenantAId);

    const tenantBBranches = await request(app.getHttpServer())
      .get('/api/v1/merchant/branches')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBBranches.body).toHaveLength(1);
    expect(tenantBBranches.body[0].id).toBe(branchB1Id);

    // Cross-tenant branch assignment in staff creation must fail
    await request(app.getHttpServer())
      .post('/api/v1/merchant/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: `bad-staff-${runSuffix}@test.local`,
        displayName: 'Cross Tenant Staff',
        role: 'seller',
        branchIds: [branchB1Id],
      })
      .expect(400);

    // Valid staff creation in Tenant A succeeds and writes audit log
    const staffEmail = `new-seller-${runSuffix}@test.local`;
    const staffRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        tenant_id: tenantBId,
        email: staffEmail,
        displayName: 'New Seller',
        password,
        role: 'seller',
        branchIds: [branchA2Id],
      })
      .expect(201);

    expect(staffRes.body.email).toBe(staffEmail);
    expect(staffRes.body.roles).toEqual(['seller']);
    expect(staffRes.body.branchIds).toEqual([branchA2Id]);
    expect(staffRes.body.passwordHash).toBeUndefined();

    const audits = await dbConn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantAId));
    expect(audits.some((a) => a.action === 'branch.created')).toBe(true);
    expect(audits.some((a) => a.action === 'staff.created')).toBe(true);
  });

  it('exposes only public store configuration for public tenant slug', async () => {
    const storeRes = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}`)
      .expect(200);

    expect(Object.keys(storeRes.body).sort()).toEqual([
      'id',
      'logoUrl',
      'name',
      'primaryColor',
      'secondaryColor',
      'slug',
      'timezone',
    ]);
    expect(storeRes.body.status).toBeUndefined();
    expect(storeRes.body.members).toBeUndefined();

    const branchesRes = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/branches`)
      .expect(200);
    expect(branchesRes.body.length).toBeGreaterThanOrEqual(2);
    for (const branch of branchesRes.body) {
      expect(branch.tenantId).toBeUndefined();
      expect(branch.isActive).toBeUndefined();
    }
  });

  it('onboards a tenant with an initial branch and starter subscription', async () => {
    const email = `onboard-${runSuffix}@test.local`;
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, displayName: 'New Store Owner' })
      .expect(201);
    createdUserIds.push(registerRes.body.user.id as string);

    const token = registerRes.body.accessToken as string;
    const slug = `onboarded-${runSuffix}`;
    const onboardRes = await request(app.getHttpServer())
      .post('/api/v1/onboarding/tenant')
      .set('Authorization', `Bearer ${token}`)
      .send({
        tenantName: 'Onboarded Grocer',
        tenantSlug: slug,
        timezone: 'Asia/Dhaka',
        branchName: 'Main Branch',
        branchCode: `MAIN-${runSuffix.slice(0, 4)}`,
        branchAddress: '25 Market Road',
      })
      .expect(201);
    expect(onboardRes.body.tenant.slug).toBe(slug);
    expect(onboardRes.body.branch.code).toContain('MAIN');
    createdTenantIds.push(onboardRes.body.tenant.id as string);

    const subscription = await request(app.getHttpServer())
      .get('/api/v1/merchant/tenant/subscription')
      .set({ Authorization: `Bearer ${token}`, 'X-Tenant-Slug': slug })
      .expect(200);
    expect(subscription.body.status).toBe('trial');
    expect(subscription.body.plan.key).toBe('starter');
  });
});
