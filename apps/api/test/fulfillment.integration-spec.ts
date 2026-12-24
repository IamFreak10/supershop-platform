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
  memberRoles,
  orderStatusHistory,
  orders,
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

describe('Phase 5 — Merchant fulfillment (integration)', () => {
  let app: INestApplication;
  let dbConn: DatabaseConnection;
  const suffix = randomUUID().slice(0, 8);
  const password = 'FulfillmentPassword!123';
  const createdUserIds: string[] = [];
  let tenantId = '';
  let tenantSlug = '';
  let branchId = '';
  let otherBranchId = '';
  let ownerToken = '';
  let sellerToken = '';
  let orderId = '';

  async function login(email: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return response.body.accessToken as string;
  }

  function auth(token: string) {
    return { Authorization: `Bearer ${token}`, 'X-Tenant-Slug': tenantSlug };
  }

  beforeAll(async () => {
    loadLocalEnvFile();
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(requestIdMiddleware);
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
    dbConn = app.get<DatabaseConnection>(DATABASE_CONNECTION);

    const roleIds = await seedRbac(dbConn.db);
    const passwordHash = await hashPassword(password);
    tenantSlug = `fulfillment-${suffix}`;
    const [tenant] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Fulfillment Shop', slug: tenantSlug, status: 'active' })
      .returning();
    if (!tenant) throw new Error('Failed to create fulfillment tenant');
    tenantId = tenant.id;

    const [branch, otherBranch] = await dbConn.db
      .insert(branches)
      .values([
        { tenantId, name: 'Main Branch', code: 'MAIN', address: 'Main address' },
        { tenantId, name: 'Other Branch', code: 'OTHER', address: 'Other address' },
      ])
      .returning();
    if (!branch || !otherBranch) throw new Error('Failed to create fulfillment branches');
    branchId = branch.id;
    otherBranchId = otherBranch.id;

    const ownerEmail = `fulfillment-owner-${suffix}@test.local`;
    const sellerEmail = `fulfillment-seller-${suffix}@test.local`;
    const [owner, seller] = await dbConn.db
      .insert(users)
      .values([
        { email: ownerEmail, displayName: 'Fulfillment Owner', passwordHash },
        { email: sellerEmail, displayName: 'Fulfillment Seller', passwordHash },
      ])
      .returning();
    if (!owner || !seller) throw new Error('Failed to create fulfillment users');
    createdUserIds.push(owner.id, seller.id);
    const [ownerMember, sellerMember] = await dbConn.db
      .insert(tenantMembers)
      .values([
        { tenantId, userId: owner.id, status: 'active' },
        { tenantId, userId: seller.id, status: 'active' },
      ])
      .returning();
    if (!ownerMember || !sellerMember) throw new Error('Failed to create fulfillment members');
    await dbConn.db.insert(memberRoles).values([
      { tenantId, tenantMemberId: ownerMember.id, roleId: roleIds.owner },
      { tenantId, tenantMemberId: sellerMember.id, roleId: roleIds.seller },
    ]);
    await dbConn.db.insert(branchMembers).values({
      tenantId,
      branchId,
      tenantMemberId: sellerMember.id,
      status: 'active',
    });
    ownerToken = await login(ownerEmail);
    sellerToken = await login(sellerEmail);

    const [cart] = await dbConn.db
      .insert(carts)
      .values({ tenantId, customerId: owner.id, branchId, status: 'converted', version: 2 })
      .returning();
    if (!cart) throw new Error('Failed to create fulfillment cart');
    const [order] = await dbConn.db
      .insert(orders)
      .values({
        tenantId,
        branchId,
        customerId: owner.id,
        cartId: cart.id,
        orderNumber: `ORD-FUL-${suffix}`,
        fulfillmentMethod: 'pickup',
        paymentMethod: 'pay_at_pickup',
        status: 'pending',
        paymentStatus: 'unpaid',
        subtotalMinor: 1000,
        totalMinor: 1000,
        idempotencyKey: `fulfillment-${suffix}`,
      })
      .returning();
    if (!order) throw new Error('Failed to create fulfillment order');
    orderId = order.id;
  });

  afterAll(async () => {
    if (dbConn) {
      const db: Database = dbConn.db;
      await db.delete(orderStatusHistory).where(eq(orderStatusHistory.tenantId, tenantId));
      await db.delete(auditLogs).where(eq(auditLogs.tenantId, tenantId));
      await db.delete(orders).where(eq(orders.tenantId, tenantId));
      await db.delete(carts).where(eq(carts.tenantId, tenantId));
      await db.delete(branchMembers).where(eq(branchMembers.tenantId, tenantId));
      await db.delete(memberRoles).where(eq(memberRoles.tenantId, tenantId));
      await db.delete(branches).where(eq(branches.tenantId, tenantId));
      await db.delete(tenantMembers).where(eq(tenantMembers.tenantId, tenantId));
      await db.delete(tenants).where(eq(tenants.id, tenantId));
      for (const userId of createdUserIds) await db.delete(users).where(eq(users.id, userId));
    }
    await app?.close();
  });

  it('enforces branch and permission boundaries', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${otherBranchId}/orders`)
      .set(auth(sellerToken))
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(sellerToken))
      .send({ status: 'confirmed' })
      .expect(403);
  });

  it('records valid transitions and issues a one-time handover code', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'confirmed' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'processing' })
      .expect(201);
    const packed = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'ready_for_pickup' })
      .expect(201);
    const handoverCode = packed.body.handoverCode as string;
    expect(handoverCode).toMatch(/^\d{6}$/);

    await dbConn.db
      .update(orders)
      .set({ handoverCodeExpiresAt: new Date(Date.now() - 1_000) })
      .where(eq(orders.id, orderId));
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'completed', handoverCode })
      .expect(409);
    await dbConn.db
      .update(orders)
      .set({ handoverCodeExpiresAt: new Date(Date.now() + 30 * 60 * 1000) })
      .where(eq(orders.id, orderId));

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'completed', handoverCode: '000000' })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'completed', handoverCode })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchId}/orders/${orderId}/transition`)
      .set(auth(ownerToken))
      .send({ status: 'completed', handoverCode })
      .expect(409);
  });
});
