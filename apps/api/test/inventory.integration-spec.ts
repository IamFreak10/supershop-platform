import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { loadLocalEnvFile } from '@supershop/config';
import {
  auditLogs,
  branches,
  branchMembers,
  branchProducts,
  eq,
  inventoryBalances,
  inventoryTransactions,
  memberRoles,
  products,
  seedRbac,
  sql,
  stockReservations,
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
import { toMilliUnits } from '../src/modules/inventory/inventory-math';
import { InventoryService } from '../src/modules/inventory/inventory.service';

describe('Day 4 — Inventory ledger, balances and atomic reservations (integration)', () => {
  let app: INestApplication;
  let dbConn: DatabaseConnection;
  let inventoryService: InventoryService;

  const runSuffix = randomUUID().slice(0, 8);
  const password = 'InventoryPassword!123';

  let tenantAId = '';
  let tenantASlug = '';
  let branchA1Id = '';
  let branchA2Id = '';
  let bpA1Id = '';
  let bpA2Id = '';

  let tenantBId = '';
  let tenantBSlug = '';
  let branchB1Id = '';
  let bpB1Id = '';

  let ownerAToken = '';
  let managerA1Token = '';
  let sellerA1Token = '';
  let ownerBToken = '';
  let ownerAUserId = '';

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  function authHeaders(token: string, slug: string) {
    return {
      Authorization: `Bearer ${token}`,
      'X-Tenant-Slug': slug,
    };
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
    inventoryService = app.get<InventoryService>(InventoryService);
    const roleIds = await seedRbac(dbConn.db);
    const passwordHash = await hashPassword(password);

    tenantASlug = `inv-tenant-a-${runSuffix}`;
    tenantBSlug = `inv-tenant-b-${runSuffix}`;

    const [tenantA] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Inventory A', slug: tenantASlug, status: 'active' })
      .returning();
    const [tenantB] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Inventory B', slug: tenantBSlug, status: 'active' })
      .returning();
    if (!tenantA || !tenantB) throw new Error('Failed to seed inventory tenants');
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    const [bA1] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantAId, name: 'A1', code: 'A1', address: 'Addr A1' })
      .returning();
    const [bA2] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantAId, name: 'A2', code: 'A2', address: 'Addr A2' })
      .returning();
    const [bB1] = await dbConn.db
      .insert(branches)
      .values({ tenantId: tenantBId, name: 'B1', code: 'B1', address: 'Addr B1' })
      .returning();
    if (!bA1 || !bA2 || !bB1) throw new Error('Failed to seed inventory branches');
    branchA1Id = bA1.id;
    branchA2Id = bA2.id;
    branchB1Id = bB1.id;

    const [prodA] = await dbConn.db
      .insert(products)
      .values({
        tenantId: tenantAId,
        name: 'Miniket Rice 5kg',
        slug: `miniket-rice-${runSuffix}`,
        baseUnit: 'pack',
        isActive: true,
      })
      .returning();
    const [prodB] = await dbConn.db
      .insert(products)
      .values({
        tenantId: tenantBId,
        name: 'Tenant B Sugar',
        slug: `sugar-b-${runSuffix}`,
        baseUnit: 'kg',
        isActive: true,
      })
      .returning();
    if (!prodA || !prodB) throw new Error('Failed to seed products');

    const [bpA1] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantAId,
        branchId: branchA1Id,
        productId: prodA.id,
        sellingPrice: '420.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    const [bpA2] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantAId,
        branchId: branchA2Id,
        productId: prodA.id,
        sellingPrice: '430.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    const [bpB1] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantBId,
        branchId: branchB1Id,
        productId: prodB.id,
        sellingPrice: '150.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    if (!bpA1 || !bpA2 || !bpB1) throw new Error('Failed to seed branch products');
    bpA1Id = bpA1.id;
    bpA2Id = bpA2.id;
    bpB1Id = bpB1.id;

    const ownerAEmail = `inv-owner-a-${runSuffix}@test.local`;
    const managerA1Email = `inv-mgr-a1-${runSuffix}@test.local`;
    const sellerA1Email = `inv-seller-a1-${runSuffix}@test.local`;
    const ownerBEmail = `inv-owner-b-${runSuffix}@test.local`;

    const insertedUsers = await dbConn.db
      .insert(users)
      .values([
        { email: ownerAEmail, displayName: 'Owner A', passwordHash },
        { email: managerA1Email, displayName: 'Manager A1', passwordHash },
        { email: sellerA1Email, displayName: 'Seller A1', passwordHash },
        { email: ownerBEmail, displayName: 'Owner B', passwordHash },
      ])
      .returning();
    const [ownerA, managerA1, sellerA1, ownerB] = insertedUsers;
    if (!ownerA || !managerA1 || !sellerA1 || !ownerB) {
      throw new Error('Failed to seed inventory users');
    }
    ownerAUserId = ownerA.id;

    const [tmOwnerA] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: ownerA.id, status: 'active' })
      .returning();
    const [tmManagerA1] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: managerA1.id, status: 'active' })
      .returning();
    const [tmSellerA1] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantAId, userId: sellerA1.id, status: 'active' })
      .returning();
    const [tmOwnerB] = await dbConn.db
      .insert(tenantMembers)
      .values({ tenantId: tenantBId, userId: ownerB.id, status: 'active' })
      .returning();
    if (!tmOwnerA || !tmManagerA1 || !tmSellerA1 || !tmOwnerB) {
      throw new Error('Failed to seed tenant memberships');
    }

    await dbConn.db.insert(memberRoles).values([
      { tenantId: tenantAId, tenantMemberId: tmOwnerA.id, roleId: roleIds.owner },
      { tenantId: tenantAId, tenantMemberId: tmManagerA1.id, roleId: roleIds.manager },
      { tenantId: tenantAId, tenantMemberId: tmSellerA1.id, roleId: roleIds.seller },
      { tenantId: tenantBId, tenantMemberId: tmOwnerB.id, roleId: roleIds.owner },
    ]);

    await dbConn.db.insert(branchMembers).values([
      {
        tenantId: tenantAId,
        branchId: branchA1Id,
        tenantMemberId: tmManagerA1.id,
        status: 'active',
      },
      {
        tenantId: tenantAId,
        branchId: branchA1Id,
        tenantMemberId: tmSellerA1.id,
        status: 'active',
      },
      {
        tenantId: tenantBId,
        branchId: branchB1Id,
        tenantMemberId: tmOwnerB.id,
        status: 'active',
      },
    ]);

    ownerAToken = await loginAs(ownerAEmail);
    managerA1Token = await loginAs(managerA1Email);
    sellerA1Token = await loginAs(sellerA1Email);
    ownerBToken = await loginAs(ownerBEmail);
  });

  afterAll(async () => {
    // Do not attempt to delete append-only inventory_transactions or restricted parent rows.
    // Every test run uses unique runSuffix-scoped tenants/users.
    await app.close();
  });

  it('enforces RBAC, branch scope, and cross-tenant isolation', async () => {
    // Manager A1 can set opening stock on Branch A1
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(managerA1Token, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'opening',
        quantityDelta: '5.000',
        idempotencyKey: `opening-a1-${runSuffix}`,
      })
      .expect(201);

    // Seller A1 can read inventory & transactions but cannot adjust
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}/inventory`)
      .set(authHeaders(sellerA1Token, tenantASlug))
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}/inventory/transactions`)
      .set(authHeaders(sellerA1Token, tenantASlug))
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(sellerA1Token, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'adjustment',
        quantityDelta: '1.000',
        idempotencyKey: `seller-adj-${runSuffix}`,
      })
      .expect(403);

    // Manager A1 cannot access Branch A2 (not assigned)
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA2Id}/inventory`)
      .set(authHeaders(managerA1Token, tenantASlug))
      .expect(403);

    // Owner A cannot access Tenant B branch or product
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchB1Id}/inventory`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpB1Id,
        transactionType: 'receive',
        quantityDelta: '2.000',
        idempotencyKey: `cross-tenant-bp-${runSuffix}`,
      })
      .expect(404);

    // Branch A2 has no leaked stock from Branch A1
    const a2Res = await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA2Id}/inventory`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .expect(200);
    expect(a2Res.body.items).toHaveLength(0);

    // Owner B cannot read Tenant A under Tenant B context
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}/inventory`)
      .set(authHeaders(ownerBToken, tenantBSlug))
      .expect(404);
  });

  it('handles adjustment idempotency, low-stock threshold, and prevents negative stock', async () => {
    const key = `receive-idemp-${runSuffix}`;
    const first = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'receive',
        quantityDelta: '3.000',
        idempotencyKey: key,
      })
      .expect(201);
    expect(first.body.idempotentReplay).toBe(false);
    expect(first.body.balance.onHandQty).toBe('8.000');

    // Duplicate key returns prior result without double-counting
    const replay = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'receive',
        quantityDelta: '3.000',
        idempotencyKey: key,
      })
      .expect(201);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.balance.onHandQty).toBe('8.000');
    expect(replay.body.transaction.id).toBe(first.body.transaction.id);

    // Same key with different payload fails with 409
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'receive',
        quantityDelta: '4.000',
        idempotencyKey: key,
      })
      .expect(409);

    // Negative adjustment beyond on-hand fails with 409
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        transactionType: 'waste',
        quantityDelta: '-99.000',
        idempotencyKey: `too-negative-${runSuffix}`,
      })
      .expect(409);

    // Threshold update & low-stock filter
    const threshRes = await request(app.getHttpServer())
      .patch(`/api/v1/merchant/branches/${branchA1Id}/inventory/${bpA1Id}`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({ lowStockThreshold: '10.000' })
      .expect(200);
    expect(threshRes.body.isLowStock).toBe(true);

    const lowStockRes = await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}/inventory?lowStockOnly=true`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .expect(200);
    expect(lowStockRes.body.items).toHaveLength(1);
    expect(lowStockRes.body.items[0].branchProductId).toBe(bpA1Id);
  });

  it('prevents overselling under concurrent final-unit reservations', async () => {
    // Give Branch A2 exactly 1.000 unit
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA2Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA2Id,
        transactionType: 'opening',
        quantityDelta: '1.000',
        idempotencyKey: `opening-a2-${runSuffix}`,
      })
      .expect(201);

    // Fire 10 concurrent reservations for the final 1.000 unit
    const attempts = Array.from({ length: 10 }, (_, idx) =>
      request(app.getHttpServer())
        .post(`/api/v1/merchant/branches/${branchA2Id}/inventory/reservations`)
        .set(authHeaders(ownerAToken, tenantASlug))
        .send({
          branchProductId: bpA2Id,
          quantity: '1.000',
          idempotencyKey: `race-a2-${runSuffix}-${idx}`,
        }),
    );

    const responses = await Promise.all(attempts);
    const succeeded = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    for (const fail of rejected) {
      expect(fail.body.code).toBe('INSUFFICIENT_STOCK');
    }

    const winning = succeeded[0];
    if (!winning) throw new Error('Expected exactly one winning reservation.');
    const winningReservationId = winning.body.reservation.id as string;

    // Duplicate reservation idempotency key replays cleanly
    const winningKey = winning.body.reservation.idempotencyKey as string;
    const replay = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA2Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA2Id,
        quantity: '1.000',
        idempotencyKey: winningKey,
      })
      .expect(201);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.reservation.id).toBe(winningReservationId);

    // Check balance is exactly 1 on hand, 1 reserved, 0 available
    const [bal] = await dbConn.db
      .select()
      .from(inventoryBalances)
      .where(eq(inventoryBalances.branchProductId, bpA2Id));
    expect(bal?.onHandQty).toBe('1.000');
    expect(bal?.reservedQty).toBe('1.000');

    // Adjustment reducing on-hand below reserved is rejected
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA2Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA2Id,
        transactionType: 'waste',
        quantityDelta: '-1.000',
        idempotencyKey: `below-reserved-${runSuffix}`,
      })
      .expect(409);

    // Release succeeds once
    const releaseKey = `release-a2-${runSuffix}`;
    const rel1 = await request(app.getHttpServer())
      .post(
        `/api/v1/merchant/branches/${branchA2Id}/inventory/reservations/${winningReservationId}/release`,
      )
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({ idempotencyKey: releaseKey })
      .expect(201);
    expect(rel1.body.reservation.status).toBe('released');
    expect(rel1.body.balance.reservedQty).toBe('0.000');
    expect(rel1.body.balance.availableQty).toBe('1.000');

    // Double-release without matching idempotency key fails
    await request(app.getHttpServer())
      .post(
        `/api/v1/merchant/branches/${branchA2Id}/inventory/reservations/${winningReservationId}/release`,
      )
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({})
      .expect(409);

    // Release with same idempotency key replays safely
    const relReplay = await request(app.getHttpServer())
      .post(
        `/api/v1/merchant/branches/${branchA2Id}/inventory/reservations/${winningReservationId}/release`,
      )
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({ idempotencyKey: releaseKey })
      .expect(201);
    expect(relReplay.body.idempotentReplay).toBe(true);

    // Reserve again and consume it
    const res2 = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA2Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA2Id,
        quantity: '1.000',
        idempotencyKey: `res2-a2-${runSuffix}`,
      })
      .expect(201);
    const consumed = await request(app.getHttpServer())
      .post(
        `/api/v1/merchant/branches/${branchA2Id}/inventory/reservations/${res2.body.reservation.id}/consume`,
      )
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({ idempotencyKey: `consume-a2-${runSuffix}` })
      .expect(201);
    expect(consumed.body.reservation.status).toBe('consumed');
    expect(consumed.body.balance.onHandQty).toBe('0.000');
    expect(consumed.body.balance.reservedQty).toBe('0.000');
    expect(consumed.body.balance.availableQty).toBe('0.000');

    // Consumed reservation cannot be released
    await request(app.getHttpServer())
      .post(
        `/api/v1/merchant/branches/${branchA2Id}/inventory/reservations/${res2.body.reservation.id}/release`,
      )
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({})
      .expect(409);

    // Verify append-only ledger matches final balance on Branch A2
    const ledgerRows = await dbConn.db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.branchProductId, bpA2Id));

    // Exact expected entries: opening(+1), reserve(-1), release(+1), reserve(-1), consume(-1)
    expect(ledgerRows).toHaveLength(5);

    const onHandSum = ledgerRows
      .filter((r) => !['reserve', 'release'].includes(r.transactionType))
      .reduce((acc, r) => acc + toMilliUnits(r.quantityDelta), 0n);
    const availableSum = ledgerRows
      .filter((r) => r.transactionType !== 'consume')
      .reduce((acc, r) => acc + toMilliUnits(r.quantityDelta), 0n);

    expect(onHandSum).toBe(0n);
    expect(availableSum).toBe(0n);
  });

  it('blocks UPDATE, DELETE, and parent cascade deletes on inventory_transactions at the DB level', async () => {
    const [sampleTx] = await dbConn.db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.branchProductId, bpA1Id))
      .limit(1);
    if (!sampleTx) throw new Error('Expected at least one ledger transaction.');

    const getPgError = async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        throw new Error('Expected query to fail, but it succeeded.');
      } catch (err) {
        const cause = (err as { cause?: { code?: string; message?: string } }).cause;
        return {
          code: cause?.code ?? (err as { code?: string }).code,
          message: cause?.message ?? (err instanceof Error ? err.message : String(err)),
        };
      }
    };

    const updateErr = await getPgError(() =>
      dbConn.db.execute(
        sql`UPDATE inventory_transactions SET note = 'tampered' WHERE id = ${sampleTx.id}`,
      ),
    );
    expect(updateErr.code).toBe('55000');
    expect(updateErr.message).toMatch(/append-only/i);

    const deleteErr = await getPgError(() =>
      dbConn.db.execute(sql`DELETE FROM inventory_transactions WHERE id = ${sampleTx.id}`),
    );
    expect(deleteErr.code).toBe('55000');
    expect(deleteErr.message).toMatch(/append-only/i);

    const deleteBpErr = await getPgError(() =>
      dbConn.db.execute(sql`DELETE FROM branch_products WHERE id = ${bpA1Id}`),
    );
    expect(deleteBpErr.code).toBe('23503');

    const deleteBranchErr = await getPgError(() =>
      dbConn.db.execute(sql`DELETE FROM branches WHERE id = ${branchA1Id}`),
    );
    expect(deleteBranchErr.code).toBe('23503');
  });

  it('handles concurrent same-idempotency-key requests safely (23505 replay)', async () => {
    const adjKey = `conc-adj-${runSuffix}`;
    const adjAttempts = Array.from({ length: 5 }, () =>
      request(app.getHttpServer())
        .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
        .set(authHeaders(ownerAToken, tenantASlug))
        .send({
          branchProductId: bpA1Id,
          transactionType: 'receive',
          quantityDelta: '2.000',
          idempotencyKey: adjKey,
        }),
    );

    const adjResponses = await Promise.all(adjAttempts);
    for (const r of adjResponses) {
      expect(r.status).toBe(201);
    }
    expect(adjResponses.filter((r) => r.body.idempotentReplay === false)).toHaveLength(1);
    expect(adjResponses.filter((r) => r.body.idempotentReplay === true)).toHaveLength(4);

    const adjTxRows = await dbConn.db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.idempotencyKey, adjKey));
    expect(adjTxRows).toHaveLength(1);

    // Concurrent reservation with exact same idempotency key
    const resKey = `conc-res-${runSuffix}`;
    const resAttempts = Array.from({ length: 5 }, () =>
      request(app.getHttpServer())
        .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
        .set(authHeaders(ownerAToken, tenantASlug))
        .send({
          branchProductId: bpA1Id,
          quantity: '1.000',
          idempotencyKey: resKey,
        }),
    );

    const resResponses = await Promise.all(resAttempts);
    for (const r of resResponses) {
      expect(r.status).toBe(201);
    }
    expect(resResponses.filter((r) => r.body.idempotentReplay === false)).toHaveLength(1);
    expect(resResponses.filter((r) => r.body.idempotentReplay === true)).toHaveLength(4);

    const resRows = await dbConn.db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.idempotencyKey, resKey));
    expect(resRows).toHaveLength(1);

    // Same reservation key with different payload returns 409 CONFLICT
    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: bpA1Id,
        quantity: '2.000',
        idempotencyKey: resKey,
      })
      .expect(409);
  });

  it('atomically expires active reservations safely across concurrent workers', async () => {
    const [expProd] = await dbConn.db
      .insert(products)
      .values({
        tenantId: tenantAId,
        name: 'Expiry Test Item',
        slug: `expiry-item-${runSuffix}`,
        baseUnit: 'pc',
        isActive: true,
      })
      .returning();
    if (!expProd) throw new Error('Failed to seed expiry product');

    const [expBp] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantAId,
        branchId: branchA1Id,
        productId: expProd.id,
        sellingPrice: '100.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    if (!expBp) throw new Error('Failed to seed expiry branch product');

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: expBp.id,
        transactionType: 'opening',
        quantityDelta: '5.000',
        idempotencyKey: `exp-opening-${runSuffix}`,
      })
      .expect(201);

    const r1 = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: expBp.id,
        quantity: '1.000',
        idempotencyKey: `exp-r1-${runSuffix}`,
      })
      .expect(201);
    const r2 = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: expBp.id,
        quantity: '2.000',
        idempotencyKey: `exp-r2-${runSuffix}`,
      })
      .expect(201);
    const rFuture = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: expBp.id,
        quantity: '1.000',
        idempotencyKey: `exp-rfuture-${runSuffix}`,
        ttlSeconds: 3600,
      })
      .expect(201);

    // Move r1 and r2 into the past so they are eligible for expiration
    await dbConn.db.execute(sql`
      UPDATE stock_reservations
      SET expires_at = now() - interval '1 minute'
      WHERE id IN (${r1.body.reservation.id}, ${r2.body.reservation.id})
    `);

    const workerResults = await Promise.all([
      inventoryService.expireReservationsBatch(10, { tenantId: tenantAId }),
      inventoryService.expireReservationsBatch(10, { tenantId: tenantAId }),
      inventoryService.expireReservationsBatch(10, { tenantId: tenantAId }),
    ]);

    const allExpiredIds = workerResults.flatMap((w) => w.expiredReservationIds);
    expect(allExpiredIds).toHaveLength(2);
    expect(new Set(allExpiredIds)).toEqual(
      new Set([r1.body.reservation.id as string, r2.body.reservation.id as string]),
    );

    const [bal] = await dbConn.db
      .select()
      .from(inventoryBalances)
      .where(eq(inventoryBalances.branchProductId, expBp.id));
    expect(bal?.onHandQty).toBe('5.000');
    expect(bal?.reservedQty).toBe('1.000');

    const [futureRow] = await dbConn.db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.id, rFuture.body.reservation.id));
    expect(futureRow?.status).toBe('active');

    const releaseRows = await dbConn.db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.branchProductId, expBp.id));
    const expireReleases = releaseRows.filter(
      (row) => row.transactionType === 'release' && row.idempotencyKey?.startsWith('expire:'),
    );
    expect(expireReleases).toHaveLength(2);

    // Subsequent sweep finds nothing left to expire for this tenant
    const secondSweep = await inventoryService.expireReservationsBatch(10, { tenantId: tenantAId });
    expect(secondSweep.expiredCount).toBe(0);
  });

  it('rolls back reserveStockInTx, releaseReservationInTx, and consumeReservationInTx on external tx failure', async () => {
    const [txProd] = await dbConn.db
      .insert(products)
      .values({
        tenantId: tenantAId,
        name: 'Tx Rollback Item',
        slug: `tx-rollback-item-${runSuffix}`,
        baseUnit: 'pc',
        isActive: true,
      })
      .returning();
    if (!txProd) throw new Error('Failed to seed tx rollback product');

    const [txBp] = await dbConn.db
      .insert(branchProducts)
      .values({
        tenantId: tenantAId,
        branchId: branchA1Id,
        productId: txProd.id,
        sellingPrice: '50.00',
        isAvailable: true,
        isSellable: true,
      })
      .returning();
    if (!txBp) throw new Error('Failed to seed tx rollback branch product');

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/adjustments`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: txBp.id,
        transactionType: 'opening',
        quantityDelta: '4.000',
        idempotencyKey: `txrb-opening-${runSuffix}`,
      })
      .expect(201);

    const snapshot = async () => {
      const [bal] = await dbConn.db
        .select()
        .from(inventoryBalances)
        .where(eq(inventoryBalances.branchProductId, txBp.id));
      const res = await dbConn.db
        .select()
        .from(stockReservations)
        .where(eq(stockReservations.branchProductId, txBp.id));
      const txs = await dbConn.db
        .select()
        .from(inventoryTransactions)
        .where(eq(inventoryTransactions.branchProductId, txBp.id));
      const audits = await dbConn.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.tenantId, tenantAId));
      return {
        onHandQty: bal?.onHandQty,
        reservedQty: bal?.reservedQty,
        version: bal?.version,
        reservationCount: res.length,
        reservationStatuses: res.map((r) => r.status),
        ledgerCount: txs.length,
        auditCount: audits.length,
      };
    };

    // 1. reserveStockInTx rollback
    const beforeReserve = await snapshot();
    await expect(
      dbConn.db.transaction(async (tx) => {
        await inventoryService.reserveStockInTx(tx, {
          tenantId: tenantAId,
          actorUserId: ownerAUserId,
          branchId: branchA1Id,
          input: {
            branchProductId: txBp.id,
            quantity: '2.000',
            idempotencyKey: `txrb-res-${runSuffix}`,
            ttlSeconds: 900,
          },
        });
        throw new Error('force reserve rollback');
      }),
    ).rejects.toThrow('force reserve rollback');
    expect(await snapshot()).toEqual(beforeReserve);

    // Seed one active reservation to test release and consume rollbacks
    const activeRes = await request(app.getHttpServer())
      .post(`/api/v1/merchant/branches/${branchA1Id}/inventory/reservations`)
      .set(authHeaders(ownerAToken, tenantASlug))
      .send({
        branchProductId: txBp.id,
        quantity: '2.000',
        idempotencyKey: `txrb-active-${runSuffix}`,
      })
      .expect(201);
    const activeResId = activeRes.body.reservation.id as string;

    // 2. releaseReservationInTx rollback
    const beforeRelease = await snapshot();
    await expect(
      dbConn.db.transaction(async (tx) => {
        await inventoryService.releaseReservationInTx(tx, {
          tenantId: tenantAId,
          actorUserId: ownerAUserId,
          branchId: branchA1Id,
          reservationId: activeResId,
          input: { idempotencyKey: `txrb-rel-${runSuffix}` },
        });
        throw new Error('force release rollback');
      }),
    ).rejects.toThrow('force release rollback');
    expect(await snapshot()).toEqual(beforeRelease);

    // 3. consumeReservationInTx rollback
    const beforeConsume = await snapshot();
    await expect(
      dbConn.db.transaction(async (tx) => {
        await inventoryService.consumeReservationInTx(tx, {
          tenantId: tenantAId,
          actorUserId: ownerAUserId,
          branchId: branchA1Id,
          reservationId: activeResId,
          input: { idempotencyKey: `txrb-con-${runSuffix}` },
        });
        throw new Error('force consume rollback');
      }),
    ).rejects.toThrow('force consume rollback');
    expect(await snapshot()).toEqual(beforeConsume);
  });
});
