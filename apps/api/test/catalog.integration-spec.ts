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
  categories,
  inArray,
  memberRoles,
  productCategoryLinks,
  products,
  productVariants,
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

describe('Day 3 — Catalog, variants and branch pricing (integration)', () => {
  let app: INestApplication;
  let dbConn: DatabaseConnection;

  const runSuffix = randomUUID().slice(0, 8);
  const password = 'CatalogPassword!123';

  let tenantAId = '';
  let tenantASlug = '';
  let branchA1Id = '';
  let branchA2Id = '';

  let tenantBId = '';
  let tenantBSlug = '';
  let branchB1Id = '';
  let productBId = '';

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

    tenantASlug = `cat-tenant-a-${runSuffix}`;
    tenantBSlug = `cat-tenant-b-${runSuffix}`;

    const [tenantA] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Catalog A', slug: tenantASlug, status: 'active' })
      .returning();
    const [tenantB] = await dbConn.db
      .insert(tenants)
      .values({ name: 'Catalog B', slug: tenantBSlug, status: 'active' })
      .returning();
    if (!tenantA || !tenantB) throw new Error('Failed to seed catalog tenants');
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;
    createdTenantIds.push(tenantAId, tenantBId);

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
    if (!bA1 || !bA2 || !bB1) throw new Error('Failed to seed catalog branches');
    branchA1Id = bA1.id;
    branchA2Id = bA2.id;
    branchB1Id = bB1.id;

    const ownerAEmail = `cat-owner-a-${runSuffix}@test.local`;
    const managerAEmail = `cat-mgr-a-${runSuffix}@test.local`;
    const sellerAEmail = `cat-seller-a-${runSuffix}@test.local`;
    const ownerBEmail = `cat-owner-b-${runSuffix}@test.local`;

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
      throw new Error('Failed to seed catalog users');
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
      throw new Error('Failed to seed catalog members');
    }

    await dbConn.db.insert(memberRoles).values([
      { tenantId: tenantAId, tenantMemberId: mOwnerA.id, roleId: roleIds.owner },
      { tenantId: tenantAId, tenantMemberId: mManagerA.id, roleId: roleIds.manager },
      { tenantId: tenantAId, tenantMemberId: mSellerA.id, roleId: roleIds.seller },
      { tenantId: tenantBId, tenantMemberId: mOwnerB.id, roleId: roleIds.owner },
    ]);

    await dbConn.db.insert(branchMembers).values([
      { tenantId: tenantAId, branchId: branchA1Id, tenantMemberId: mManagerA.id, status: 'active' },
      { tenantId: tenantAId, branchId: branchA1Id, tenantMemberId: mSellerA.id, status: 'active' },
    ]);

    ownerAToken = await loginAs(ownerAEmail);
    managerAToken = await loginAs(managerAEmail);
    sellerAToken = await loginAs(sellerAEmail);
    ownerBToken = await loginAs(ownerBEmail);

    const bProdRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Tenant B Tea', slug: 'tenant-b-tea', baseUnit: 'pack' })
      .expect(201);
    productBId = bProdRes.body.id as string;
  });

  afterAll(async () => {
    if (dbConn) {
      const db: Database = dbConn.db;
      await db.delete(auditLogs).where(inArray(auditLogs.tenantId, createdTenantIds));
      await db.delete(branchProducts).where(inArray(branchProducts.tenantId, createdTenantIds));
      await db
        .delete(productCategoryLinks)
        .where(inArray(productCategoryLinks.tenantId, createdTenantIds));
      await db.delete(productVariants).where(inArray(productVariants.tenantId, createdTenantIds));
      await db.delete(products).where(inArray(products.tenantId, createdTenantIds));
      await db.delete(categories).where(inArray(categories.tenantId, createdTenantIds));
      await db.delete(branchMembers).where(inArray(branchMembers.tenantId, createdTenantIds));
      await db.delete(memberRoles).where(inArray(memberRoles.tenantId, createdTenantIds));
      await db.delete(branches).where(inArray(branches.tenantId, createdTenantIds));
      await db.delete(tenantMembers).where(inArray(tenantMembers.tenantId, createdTenantIds));
      await db.delete(tenants).where(inArray(tenants.id, createdTenantIds));
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('isolates branch prices and hides inactive or unavailable products publicly', async () => {
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/categories')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Grains', slug: 'grains' })
      .expect(201);

    const activeProdRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        tenant_id: tenantBId,
        name: 'Rice 5kg',
        slug: 'rice-5kg',
        baseUnit: 'pack',
        categoryIds: [catRes.body.id],
      })
      .expect(201);
    expect(activeProdRes.body.tenantId).toBe(tenantAId);

    const variantRes = await request(app.getHttpServer())
      .post(`/api/v1/merchant/products/${activeProdRes.body.id}/variants`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        sku: 'RICE-5KG',
        variantName: '5kg bag',
        unitValue: '5.000',
        unitLabel: 'kg',
      })
      .expect(201);

    const inactiveProdRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Hidden Oil',
        slug: 'hidden-oil',
        baseUnit: 'bottle',
        isActive: false,
      })
      .expect(201);

    // Price in A1 = 450.00 (available); A2 = 475.00 (available)
    await request(app.getHttpServer())
      .put(`/api/v1/merchant/branches/${branchA1Id}/products`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        productId: activeProdRes.body.id,
        variantId: variantRes.body.id,
        sellingPrice: '450.00',
        isAvailable: true,
        isSellable: true,
      })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/merchant/branches/${branchA2Id}/products`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        productId: activeProdRes.body.id,
        variantId: variantRes.body.id,
        sellingPrice: '475.00',
        isAvailable: true,
        isSellable: true,
      })
      .expect(200);

    // Assign inactive product to A1 as available -> still must NOT appear publicly
    await request(app.getHttpServer())
      .put(`/api/v1/merchant/branches/${branchA1Id}/products`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        productId: inactiveProdRes.body.id,
        sellingPrice: '200.00',
        isAvailable: true,
        isSellable: true,
      })
      .expect(200);

    const catalogA1 = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/branches/${branchA1Id}/catalog`)
      .expect(200);
    expect(catalogA1.body.items).toHaveLength(1);
    expect(catalogA1.body.items[0].sellingPrice).toBe('450.00');

    const catalogA2 = await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/branches/${branchA2Id}/catalog?category=grains`)
      .expect(200);
    expect(catalogA2.body.items).toHaveLength(1);
    expect(catalogA2.body.items[0].sellingPrice).toBe('475.00');

    // Inactive product detail returns 404 publicly
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/products/${inactiveProdRes.body.id}`)
      .expect(404);

    // Cross-tenant product ID on public store returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantASlug}/products/${productBId}`)
      .expect(404);
  });

  it('blocks cross-tenant product/branch assignments and enforces RBAC', async () => {
    // Tenant A owner cannot read Tenant B product by UUID
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/products/${productBId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(404);

    // Tenant A owner cannot price Tenant B product on Branch A1
    await request(app.getHttpServer())
      .put(`/api/v1/merchant/branches/${branchA1Id}/products`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        productId: productBId,
        sellingPrice: '100.00',
        isAvailable: true,
        isSellable: true,
      })
      .expect(400);

    // Tenant A owner cannot access Tenant B branch products
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchB1Id}/products`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(404);

    // Seller cannot create products or modify branch pricing
    await request(app.getHttpServer())
      .post('/api/v1/merchant/products')
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ name: 'Seller Nope', slug: 'seller-nope', baseUnit: 'pcs' })
      .expect(403);

    // Seller CAN read assigned branch products
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA1Id}/products`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .expect(200);

    // Manager CANNOT access unassigned Branch A2 products
    await request(app.getHttpServer())
      .get(`/api/v1/merchant/branches/${branchA2Id}/products`)
      .set('Authorization', `Bearer ${managerAToken}`)
      .expect(403);

    // Public catalog for wrong tenant + branch returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${tenantBSlug}/branches/${branchA1Id}/catalog`)
      .expect(404);
  });

  it('issues signed upload metadata and rejects disallowed file types', async () => {
    const okRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products/upload-url')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ fileName: 'rice.jpg', contentType: 'image/jpeg', sizeBytes: 120_000 })
      .expect(201);
    expect(okRes.body.objectKey).toContain(`tenants/${tenantAId}/products/`);
    expect(okRes.body.uploadUrl).toBeDefined();

    await request(app.getHttpServer())
      .post('/api/v1/merchant/products/upload-url')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ fileName: 'bad.exe', contentType: 'application/octet-stream', sizeBytes: 100 })
      .expect(400);
  });

  it('manages multiple product images with ordering, limits and tenant isolation', async () => {
    const api = () => request(app.getHttpServer());
    const owner = { Authorization: `Bearer ${ownerAToken}`, 'x-tenant-id': tenantAId };
    const seller = { Authorization: `Bearer ${sellerAToken}`, 'x-tenant-id': tenantAId };
    const key = (tenantId: string) => `tenants/${tenantId}/products/${randomUUID()}.jpg`;

    const product = await api()
      .post('/api/v1/merchant/products')
      .set(owner)
      .send({ name: 'Gallery item', slug: `gallery-${runSuffix}`, baseUnit: 'piece' })
      .expect(201);
    const base = `/api/v1/merchant/products/${product.body.id}`;

    await api()
      .post(`${base}/images`)
      .set(seller)
      .send({ imageKey: key(tenantAId) })
      .expect(403);
    await api()
      .post(`${base}/images`)
      .set(owner)
      .send({ imageKey: key(tenantBId) })
      .expect(400);
    await api()
      .post(`/api/v1/merchant/products/${productBId}/images`)
      .set(owner)
      .send({ imageKey: key(tenantAId) })
      .expect(404);

    let images: { id: string; imageUrl: string }[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await api()
        .post(`${base}/images`)
        .set(owner)
        .send({ imageKey: key(tenantAId) })
        .expect(201);
      images = res.body;
    }
    await api()
      .post(`${base}/images`)
      .set(owner)
      .send({ imageKey: key(tenantAId) })
      .expect(400);

    const reversed = images.map((image) => image.id).reverse();
    await api()
      .put(`${base}/images/order`)
      .set(owner)
      .send({ imageIds: reversed.slice(1) })
      .expect(400);
    await api().put(`${base}/images/order`).set(owner).send({ imageIds: reversed }).expect(200);

    let detail = await api().get(base).set(owner).expect(200);
    expect(detail.body.images.map((image: { id: string }) => image.id)).toEqual(reversed);
    expect(detail.body.imageUrl).toBe(images[5]?.imageUrl);

    await api().delete(`${base}/images/${reversed[0]}`).set(owner).expect(200);
    detail = await api().get(base).set(owner).expect(200);
    expect(detail.body.images).toHaveLength(5);
    expect(detail.body.imageUrl).toBe(images[4]?.imageUrl);
  });

  it('uploads real image bytes through signed local media endpoint, serves them, and rejects fake payloads', async () => {
    const jpegBytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
      0x01, 0xff, 0xd9,
    ]);
    const signedRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products/upload-url')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ fileName: 'real.jpg', contentType: 'image/jpeg', sizeBytes: jpegBytes.length })
      .expect(201);

    const parsedUpload = new URL(signedRes.body.uploadUrl as string);
    const uploadPath = `${parsedUpload.pathname}${parsedUpload.search}`;

    // Reject oversized payload beyond signed maxBytes
    await request(app.getHttpServer())
      .put(uploadPath)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from('not-a-real-jpeg-file-oversized'))
      .expect(413);

    // Reject spoofed non-image bytes within maxBytes even with a valid signature
    await request(app.getHttpServer())
      .put(uploadPath)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from('not-a-real-jpg-123'))
      .expect(400);

    // Accept genuine JPEG bytes
    const putRes = await request(app.getHttpServer())
      .put(uploadPath)
      .set('Content-Type', 'image/jpeg')
      .send(jpegBytes)
      .expect(200);
    expect(putRes.body.objectKey).toBe(signedRes.body.objectKey);

    // Serve back exact bytes with nosniff
    const publicPath = new URL(signedRes.body.publicUrl as string).pathname;
    const getRes = await request(app.getHttpServer())
      .get(publicPath)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(getRes.headers['content-type']).toContain('image/jpeg');
    expect(getRes.headers['x-content-type-options']).toBe('nosniff');
    expect((getRes.body as Buffer).equals(jpegBytes)).toBe(true);

    // Attach to product and delete — file should also be cleaned up from local media storage
    const prodRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/products')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Media upload item', slug: `media-item-${runSuffix}`, baseUnit: 'piece' })
      .expect(201);
    const added = await request(app.getHttpServer())
      .post(`/api/v1/merchant/products/${prodRes.body.id}/images`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ imageKey: signedRes.body.objectKey })
      .expect(201);
    const imageId = added.body[0].id as string;

    await request(app.getHttpServer())
      .delete(`/api/v1/merchant/products/${prodRes.body.id}/images/${imageId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    await request(app.getHttpServer()).get(publicPath).expect(404);
  });
});
