import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { loadLocalEnvFile } from '@supershop/config';
import {
  and,
  branches,
  branchProducts,
  categories,
  eq,
  inArray,
  memberRoles,
  phoneOtpChallenges,
  productCategoryLinks,
  productImages,
  products,
  pushDeviceTokens,
  seedRbac,
  sql,
  tenantMembers,
  tenants,
  users,
  type DatabaseConnection,
} from '@supershop/database';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { requestIdMiddleware } from '../src/common/middleware/request-id.middleware';
import { DATABASE_CONNECTION } from '../src/modules/database/database.module';
import { hashPassword } from '../src/modules/identity/password.util';

describe('Phase 6 — Customer experience, timeline, OTP & notifications (integration)', () => {
  let app: INestApplication;
  let dbConn: DatabaseConnection;
  const suffix = randomUUID().slice(0, 8);
  const password = 'CustomerPassword!123';
  const createdPhones: string[] = [];

  let tenantASlug = '';
  let tenantAId = '';
  let tenantBSlug = '';
  let branchAId = '';
  let branchProductId = '';
  let ownerAToken = '';
  let otherCustomerToken = '';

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

    tenantASlug = `phase6-a-${suffix}`;
    tenantBSlug = `phase6-b-${suffix}`;

    const [tenantA, tenantB] = await dbConn.db
      .insert(tenants)
      .values([
        { name: 'Phase 6 Shop A', slug: tenantASlug, status: 'active' },
        { name: 'Phase 6 Shop B', slug: tenantBSlug, status: 'active' },
      ])
      .returning();
    if (!tenantA || !tenantB) throw new Error('Failed to create tenants');
    tenantAId = tenantA.id;

    const [branchA] = await dbConn.db
      .insert(branches)
      .values({
        tenantId: tenantAId,
        name: 'Central Branch',
        code: 'CEN-01',
        address: '10 Main Street',
      })
      .returning();
    if (!branchA) throw new Error('Failed to create branch');
    branchAId = branchA.id;

    const ownerEmail = `phase6-owner-${suffix}@test.local`;
    const otherEmail = `phase6-other-${suffix}@test.local`;
    const [ownerUser, otherUser] = await dbConn.db
      .insert(users)
      .values([
        { email: ownerEmail, displayName: 'Phase 6 Owner', passwordHash },
        { email: otherEmail, displayName: 'Other Customer', passwordHash },
      ])
      .returning();
    if (!ownerUser || !otherUser) throw new Error('Failed to create users');

    const [ownerMember] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: ownerUser.id, status: 'active' })
      .returning();
    if (!ownerMember) throw new Error('Failed to create tenant member');
    await dbConn.db.insert(memberRoles).values({
      tenantId: tenantAId,
      tenantMemberId: ownerMember.id,
      roleId: roleIds.owner,
    });

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerEmail, password })
      .expect(200);
    ownerAToken = ownerLogin.body.accessToken as string;

    const otherLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: otherEmail, password })
      .expect(200);
    otherCustomerToken = otherLogin.body.accessToken as string;

    // Seed category, product, image, branch price, and opening stock
    const [cat] = await dbConn.db
      .insert(categories)
      .values({ tenantId: tenantAId, name: 'Fresh Produce', slug: 'fresh-produce' })
      .returning();
    const [prod] = await dbConn.db
      .insert(products)
      .values({
        tenantId: tenantAId,
        name: 'Gala Apples',
        slug: 'gala-apples',
        baseUnit: 'kg',
        isActive: true,
      })
      .returning();
    if (!cat || !prod) throw new Error('Failed to seed catalog');
    await dbConn.db.insert(productCategoryLinks).values({
      tenantId: tenantAId,
      productId: prod.id,
      categoryId: cat.id,
    });
    await dbConn.db.insert(productImages).values({
      tenantId: tenantAId,
      productId: prod.id,
      imageKey: `tenants/${tenantAId}/products/${randomUUID()}.jpg`,
      imageUrl: 'https://cdn.example.com/apples.jpg',
      sortOrder: 0,
    });
    const [bp] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantAId,
        branchId: branchAId,
        productId: prod.id,
        sellingPrice: '320.00',
        compareAtPrice: '380.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    if (!bp) throw new Error('Failed to seed branch product');
    branchProductId = bp.id;

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchAId}/inventory/adjustments`)
      .set({ Authorization: `Bearer ${ownerAToken}`, 'X-Tenant-Slug': tenantASlug })
      .send({
        branchProductId,
        transactionType: 'opening',
        quantityDelta: '10.000',
        idempotencyKey: `opening-${suffix}`,
      })
      .expect(201);
  });

  afterAll(async () => {
    // Do not attempt to delete append-only inventory_transactions or restricted parent rows.
    // Every test run uses unique suffix-scoped tenants/users; only clean up ephemeral OTP rows.
    if (dbConn && createdPhones.length > 0) {
      await dbConn.db
        .delete(phoneOtpChallenges)
        .where(inArray(phoneOtpChallenges.phone, createdPhones));
    }
    await app?.close();
  });

  it('serves enriched public categories and catalog with images for guest browsing', async () => {
    const catRes = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/categories`)
      .expect(200);
    expect(catRes.body.items).toHaveLength(1);
    expect(catRes.body.items[0].name).toBe('Fresh Produce');

    const catalogRes = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/branches/${branchAId}/catalog`)
      .expect(200);
    expect(catalogRes.body.items).toHaveLength(1);
    expect(catalogRes.body.items[0].category).toBe('Fresh Produce');
    expect(catalogRes.body.items[0].categories).toEqual([
      { slug: 'fresh-produce', name: 'Fresh Produce' },
    ]);
    expect(catalogRes.body.items[0].images).toHaveLength(1);
    expect(catalogRes.body.items[0].imageUrl).toBe('https://cdn.example.com/apples.jpg');
  });

  it('enforces OTP verification attempts, resend cooldown, expiry, and lockout', async () => {
    const phone = `+88017${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    createdPhones.push(phone);

    const formattedPhone = `${phone.slice(0, 4)} ${phone.slice(4, 9)}-${phone.slice(9)}`;
    const sent = await request(app.getHttpServer())
      .post('/api/v1/auth/send-otp')
      .send({ phone: formattedPhone })
      .expect(200);
    expect(sent.body.sent).toBe(true);
    const code = sent.body.devCode as string;
    expect(code).toMatch(/^\d{6}$/);

    // Immediate resend to the same normalized phone is throttled by the cooldown
    await request(app.getHttpServer()).post('/api/v1/auth/send-otp').send({ phone }).expect(429);

    const badCode = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-otp')
        .send({ phone, code: badCode })
        .expect(401);
    }
    // 5th failed attempt locks and consumes the challenge
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phone, code: badCode })
      .expect(429);

    // Even the real code now fails until a fresh OTP is issued
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phone, code })
      .expect(401);

    // Expired OTP challenge fails with 409 Conflict
    const expiredPhone = `+88019${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    createdPhones.push(expiredPhone);
    const expiredSend = await request(app.getHttpServer())
      .post('/api/v1/auth/send-otp')
      .send({ phone: expiredPhone })
      .expect(200);
    await dbConn.db.execute(sql`
      UPDATE phone_otp_challenges
      SET expires_at = now() - interval '1 minute'
      WHERE phone = ${expiredPhone}
    `);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phone: expiredPhone, code: expiredSend.body.devCode })
      .expect(409);
  });

  it('runs the full customer journey with timeline, notifications, push tokens, and isolation', async () => {
    const phone = `+88018${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    createdPhones.push(phone);

    const sent = await request(app.getHttpServer())
      .post('/api/v1/auth/send-otp')
      .send({ phone })
      .expect(200);
    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ phone, code: sent.body.devCode, displayName: 'Nadia' })
      .expect(200);
    const customerToken = verified.body.accessToken as string;

    const custAuthA = { Authorization: `Bearer ${customerToken}`, 'X-Tenant-Slug': tenantASlug };
    const custAuthB = { Authorization: `Bearer ${customerToken}`, 'X-Tenant-Slug': tenantBSlug };
    const otherAuthA = {
      Authorization: `Bearer ${otherCustomerToken}`,
      'X-Tenant-Slug': tenantASlug,
    };
    const merchantAuthA = { Authorization: `Bearer ${ownerAToken}`, 'X-Tenant-Slug': tenantASlug };

    const paymentMethods = await request(app.getHttpServer())
      .get('/api/v1/store/payment-methods')
      .set(custAuthA)
      .expect(200);
    expect(paymentMethods.body.sslcommerzSandboxEnabled).toBe(false);

    // Register & re-register push token idempotently; raw token must not be echoed back
    const sharedPushToken = `ExponentPushToken[test-${suffix}]`;
    const pushRes = await request(app.getHttpServer())
      .post('/api/v1/store/push-tokens')
      .set(custAuthA)
      .send({
        token: sharedPushToken,
        platform: 'expo',
        deviceLabel: 'Pixel Test',
      })
      .expect(201);
    expect(pushRes.body.isActive).toBe(true);
    expect(pushRes.body.token).toBeUndefined();

    // Shared device handoff: when another user registers the same token, previous binding deactivates
    await request(app.getHttpServer())
      .post('/api/v1/store/push-tokens')
      .set(otherAuthA)
      .send({ token: sharedPushToken, platform: 'expo', deviceLabel: 'Shared Pixel' })
      .expect(201);
    const activeTokenOwners = await dbConn.db
      .select({ userId: pushDeviceTokens.userId, isActive: pushDeviceTokens.isActive })
      .from(pushDeviceTokens)
      .where(and(eq(pushDeviceTokens.token, sharedPushToken), eq(pushDeviceTokens.isActive, true)));
    expect(activeTokenOwners).toHaveLength(1);
    expect(activeTokenOwners[0]?.userId).not.toBe(verified.body.user.id);

    // Re-bind back to customer and confirm cleanup works
    await request(app.getHttpServer())
      .post('/api/v1/store/push-tokens')
      .set(custAuthA)
      .send({ token: sharedPushToken, platform: 'expo', deviceLabel: 'Pixel Test' })
      .expect(201);

    // Add item, fetch quote, place order idempotently
    const cart = await request(app.getHttpServer())
      .post('/api/v1/store/cart/items')
      .set(custAuthA)
      .send({ branchId: branchAId, branchProductId, quantity: '2.000' })
      .expect(201);

    const quote = await request(app.getHttpServer())
      .post('/api/v1/store/checkout/quote')
      .set(custAuthA)
      .send({
        cartId: cart.body.id,
        expectedVersion: cart.body.version,
        fulfillmentMethod: 'pickup',
        pickupBranchId: branchAId,
      })
      .expect(201);
    expect(quote.body.totalMinor).toBe(64000);

    const idempotencyKey = `phase6-checkout-${suffix}`;
    const checkoutPayload = {
      cartId: cart.body.id,
      expectedVersion: cart.body.version,
      fulfillmentMethod: 'pickup',
      paymentMethod: 'pay_at_pickup',
      pickupBranchId: branchAId,
    };
    await request(app.getHttpServer())
      .post('/api/v1/store/checkout')
      .set({ ...custAuthA, 'idempotency-key': `sandbox-disabled-${suffix}` })
      .send({ ...checkoutPayload, paymentMethod: 'sslcommerz_sandbox' })
      .expect(503);

    const firstOrder = await request(app.getHttpServer())
      .post('/api/v1/store/checkout')
      .set({ ...custAuthA, 'idempotency-key': idempotencyKey })
      .send(checkoutPayload)
      .expect(201);
    const replayOrder = await request(app.getHttpServer())
      .post('/api/v1/store/checkout')
      .set({ ...custAuthA, 'idempotency-key': idempotencyKey })
      .send(checkoutPayload)
      .expect(201);
    expect(replayOrder.body.order.id).toBe(firstOrder.body.order.id);
    const orderId = firstOrder.body.order.id as string;

    const savedList = await request(app.getHttpServer())
      .post('/api/v1/store/saved-lists')
      .set(custAuthA)
      .send({ branchId: branchAId, name: 'Weekly fruit' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/store/saved-lists/${savedList.body.id}/items`)
      .set(custAuthA)
      .send({ branchProductId, quantity: '3.000' })
      .expect(201);
    const savedLists = await request(app.getHttpServer())
      .get('/api/v1/store/saved-lists')
      .set(custAuthA)
      .expect(200);
    expect(savedLists.body.items).toHaveLength(1);
    expect(savedLists.body.items[0].items).toHaveLength(1);

    const savedCart = await request(app.getHttpServer())
      .post(`/api/v1/store/saved-lists/${savedList.body.id}/add-to-cart`)
      .set(custAuthA)
      .expect(201);
    expect(savedCart.body.addedCount).toBe(1);

    const reorderCart = await request(app.getHttpServer())
      .post(`/api/v1/store/orders/${orderId}/reorder`)
      .set(custAuthA)
      .expect(201);
    expect(reorderCart.body.orderId).toBe(orderId);
    expect(reorderCart.body.addedCount).toBe(1);

    // Customer detail omits internal secrets and includes branch, amounts, and initial timeline
    const initialDetail = await request(app.getHttpServer())
      .get(`/api/v1/store/orders/${orderId}`)
      .set(custAuthA)
      .expect(200);
    expect(initialDetail.body.order.handoverCodeHash).toBeUndefined();
    expect(initialDetail.body.order.idempotencyKey).toBeUndefined();
    expect(initialDetail.body.order.handoverReady).toBe(false);
    expect(initialDetail.body.order.subtotalMinor).toBe(64000);
    expect(initialDetail.body.order.deliveryFeeMinor).toBe(0);
    expect(initialDetail.body.order.totalMinor).toBe(64000);
    expect(initialDetail.body.branch.name).toBe('Central Branch');
    expect(initialDetail.body.history).toHaveLength(1);
    expect(initialDetail.body.history[0].toStatus).toBe('pending');

    // Cross-user and cross-tenant isolation
    await request(app.getHttpServer())
      .get(`/api/v1/store/orders/${orderId}`)
      .set(otherAuthA)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/store/orders/${orderId}`)
      .set(custAuthB)
      .expect(404);

    // Merchant advances order through full pickup lifecycle
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchAId}/orders/${orderId}/transition`)
      .set(merchantAuthA)
      .send({ status: 'confirmed', reason: 'Accepted by staff' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchAId}/orders/${orderId}/transition`)
      .set(merchantAuthA)
      .send({ status: 'processing' })
      .expect(201);
    const ready = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchAId}/orders/${orderId}/transition`)
      .set(merchantAuthA)
      .send({ status: 'ready_for_pickup' })
      .expect(201);

    const readyDetail = await request(app.getHttpServer())
      .get(`/api/v1/store/orders/${orderId}`)
      .set(custAuthA)
      .expect(200);
    expect(readyDetail.body.order.handoverReady).toBe(true);
    expect(readyDetail.body.order.handoverCodeHash).toBeUndefined();
    expect(readyDetail.body.order.handoverCodeExpiresAt).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchAId}/orders/${orderId}/transition`)
      .set(merchantAuthA)
      .send({ status: 'completed', handoverCode: ready.body.handoverCode })
      .expect(201);

    const finalDetail = await request(app.getHttpServer())
      .get(`/api/v1/store/orders/${orderId}`)
      .set(custAuthA)
      .expect(200);
    expect(finalDetail.body.order.handoverReady).toBe(false);
    expect(finalDetail.body.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'pending',
      'confirmed',
      'processing',
      'ready_for_pickup',
      'completed',
    ]);

    // In-app notifications: 5 events, strict scoping, read + read-all
    const notifList = await request(app.getHttpServer())
      .get('/api/v1/store/notifications')
      .set(custAuthA)
      .expect(200);
    expect(notifList.body.items).toHaveLength(5);
    expect(notifList.body.unreadCount).toBe(5);

    const tenantBNotifs = await request(app.getHttpServer())
      .get('/api/v1/store/notifications')
      .set(custAuthB)
      .expect(200);
    expect(tenantBNotifs.body.items).toHaveLength(0);

    const firstNotifId = notifList.body.items[0].id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/store/notifications/${firstNotifId}/read`)
      .set(otherAuthA)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/store/notifications/${firstNotifId}/read`)
      .set(custAuthA)
      .expect(200);

    const afterOneRead = await request(app.getHttpServer())
      .get('/api/v1/store/notifications?unreadOnly=true')
      .set(custAuthA)
      .expect(200);
    expect(afterOneRead.body.unreadCount).toBe(4);
    expect(afterOneRead.body.items).toHaveLength(4);

    const tenantBMarkAll = await request(app.getHttpServer())
      .post('/api/v1/store/notifications/read-all')
      .set(custAuthB)
      .expect(200);
    expect(tenantBMarkAll.body.updatedCount).toBe(0);

    const markAllRes = await request(app.getHttpServer())
      .post('/api/v1/store/notifications/read-all')
      .set(custAuthA)
      .expect(200);
    expect(markAllRes.body.updatedCount).toBe(4);

    // Unregister push token
    const unregRes = await request(app.getHttpServer())
      .delete('/api/v1/store/push-tokens')
      .set(custAuthA)
      .send({ token: sharedPushToken })
      .expect(200);
    expect(unregRes.body.removed).toBe(true);
  });
});
