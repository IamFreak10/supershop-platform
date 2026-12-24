import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { CheckoutQuoteRequest, CheckoutRequest } from '@supershop/contracts';
import {
  and,
  cartItems,
  carts,
  desc,
  eq,
  idempotencyKeys,
  orderItems,
  orders,
  sql,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import { InventoryService } from '../inventory/inventory.service';
import { PricingService } from './pricing.service';

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly pricingService: PricingService,
    private readonly inventoryService: InventoryService,
  ) {}

  async getQuote(tenantId: string, customerId: string, input: CheckoutQuoteRequest) {
    const [cart] = await this.dbConn.db
      .select()
      .from(carts)
      .where(
        and(
          eq(carts.id, input.cartId),
          eq(carts.tenantId, tenantId),
          eq(carts.customerId, customerId),
        ),
      )
      .limit(1);

    if (!cart || cart.status !== 'active') {
      throw DomainError.notFound('Active cart not found.');
    }
    if (cart.version !== input.expectedVersion) {
      throw DomainError.conflict('Cart has been modified. Please refresh and retry.');
    }
    if (
      input.fulfillmentMethod === 'pickup' &&
      input.pickupBranchId &&
      input.pickupBranchId !== cart.branchId
    ) {
      throw DomainError.badRequest('Pickup branch must match the cart branch.');
    }

    const items = await this.dbConn.db
      .select({
        branchProductId: cartItems.branchProductId,
        quantity: cartItems.quantity,
      })
      .from(cartItems)
      .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

    return this.pricingService.calculateCartQuote(this.dbConn.db, {
      tenantId,
      branchId: cart.branchId,
      cartId: cart.id,
      cartVersion: cart.version,
      cartItems: items,
    });
  }

  async checkout(
    tenantId: string,
    customerId: string,
    idempotencyKey: string,
    input: CheckoutRequest,
  ) {
    const requestHash = this.computeRequestHash(input);

    return this.dbConn.db.transaction(async (tx) => {
      // 1. Atomic idempotency claim
      const [insertedClaim] = await tx
        .insert(idempotencyKeys)
        .values({
          tenantId,
          customerId,
          idempotencyKey,
          requestHash,
          resourceType: 'order',
        })
        .onConflictDoNothing({
          target: [
            idempotencyKeys.tenantId,
            idempotencyKeys.customerId,
            idempotencyKeys.idempotencyKey,
          ],
        })
        .returning();

      if (!insertedClaim) {
        const [existingClaim] = await tx
          .select()
          .from(idempotencyKeys)
          .where(
            and(
              eq(idempotencyKeys.tenantId, tenantId),
              eq(idempotencyKeys.customerId, customerId),
              eq(idempotencyKeys.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);

        if (!existingClaim) {
          throw DomainError.conflict('Unable to claim idempotency key. Please retry.');
        }
        if (existingClaim.requestHash !== requestHash) {
          throw DomainError.conflict(
            'Idempotency key was already used with a different checkout payload.',
          );
        }
        if (existingClaim.responseBody) {
          return existingClaim.responseBody;
        }
        throw DomainError.conflict('A checkout request with this key is already in progress.');
      }

      // 2. Lock cart row & verify ownership / status / version
      const lockedCartResult = await tx.execute<{
        id: string;
        tenant_id: string;
        customer_id: string;
        branch_id: string;
        status: 'active' | 'converted' | 'abandoned';
        version: number;
      }>(sql`
        SELECT id, tenant_id, customer_id, branch_id, status, version
        FROM carts
        WHERE id = ${input.cartId}
          AND tenant_id = ${tenantId}
          AND customer_id = ${customerId}
        FOR UPDATE
      `);

      const cart = lockedCartResult.rows[0];
      if (!cart || cart.status !== 'active') {
        throw DomainError.notFound('Active cart not found.');
      }
      if (cart.version !== input.expectedVersion) {
        throw DomainError.conflict('Cart has been modified. Please refresh and retry.');
      }
      if (
        input.fulfillmentMethod === 'pickup' &&
        input.pickupBranchId &&
        input.pickupBranchId !== cart.branch_id
      ) {
        throw DomainError.badRequest('Pickup branch must match the cart branch.');
      }

      // 3. Load cart items and recalculate authoritative prices server-side
      const items = await tx
        .select({
          branchProductId: cartItems.branchProductId,
          quantity: cartItems.quantity,
        })
        .from(cartItems)
        .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

      const quote = await this.pricingService.calculateCartQuote(tx, {
        tenantId,
        branchId: cart.branch_id,
        cartId: cart.id,
        cartVersion: cart.version,
        cartItems: items,
      });

      // 4. Create order (pending / unpaid)
      const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const [order] = await tx
        .insert(orders)
        .values({
          tenantId,
          branchId: cart.branch_id,
          customerId,
          cartId: cart.id,
          orderNumber,
          fulfillmentMethod: input.fulfillmentMethod,
          paymentMethod: input.paymentMethod,
          status: 'pending',
          paymentStatus: 'unpaid',
          currency: quote.currency,
          subtotalMinor: quote.subtotalMinor,
          discountMinor: quote.discountMinor,
          taxMinor: quote.taxMinor,
          deliveryFeeMinor: quote.deliveryFeeMinor,
          totalMinor: quote.totalMinor,
          idempotencyKey,
          notes: input.notes ?? null,
        })
        .returning();

      if (!order) {
        throw new Error('Failed to create order.');
      }

      // 5. Insert order item snapshots & reserve inventory using Day 4 helper
      const createdItems = [];
      for (const line of quote.items) {
        const [orderItem] = await tx
          .insert(orderItems)
          .values({
            tenantId,
            orderId: order.id,
            branchProductId: line.branchProductId,
            productName: line.productName,
            variantName: line.variantName,
            sku: line.sku,
            quantity: line.quantity,
            unitPriceMinor: line.unitPriceMinor,
            discountMinor: line.discountMinor,
            taxMinor: line.taxMinor,
            lineTotalMinor: line.lineTotalMinor,
          })
          .returning();

        if (!orderItem) {
          throw new Error('Failed to create order item snapshot.');
        }
        createdItems.push(orderItem);

        await this.inventoryService.reserveStockInTx(tx, {
          tenantId,
          actorUserId: customerId,
          branchId: cart.branch_id,
          input: {
            branchProductId: line.branchProductId,
            quantity: line.quantity,
            idempotencyKey: `order:${order.id}:${orderItem.id}`,
            orderId: order.id,
            orderItemId: orderItem.id,
            ttlSeconds: 900,
            note: `Order ${orderNumber}`,
          },
        });
      }

      // 6. Convert cart
      await tx
        .update(carts)
        .set({ status: 'converted', version: cart.version + 1, updatedAt: new Date() })
        .where(and(eq(carts.id, cart.id), eq(carts.tenantId, tenantId)));

      // 7. Build & persist idempotent response
      const responseBody = {
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          branchId: order.branchId,
          cartId: order.cartId,
          fulfillmentMethod: order.fulfillmentMethod,
          paymentMethod: order.paymentMethod,
          status: order.status,
          paymentStatus: order.paymentStatus,
          currency: order.currency,
          subtotalMinor: order.subtotalMinor,
          discountMinor: order.discountMinor,
          taxMinor: order.taxMinor,
          deliveryFeeMinor: order.deliveryFeeMinor,
          totalMinor: order.totalMinor,
          createdAt: order.createdAt,
        },
        items: createdItems.map((item) => ({
          id: item.id,
          branchProductId: item.branchProductId,
          productName: item.productName,
          variantName: item.variantName,
          sku: item.sku,
          quantity: item.quantity,
          unitPriceMinor: item.unitPriceMinor,
          discountMinor: item.discountMinor,
          taxMinor: item.taxMinor,
          lineTotalMinor: item.lineTotalMinor,
        })),
      };

      await tx
        .update(idempotencyKeys)
        .set({
          resourceId: order.id,
          responseStatus: 201,
          responseBody,
        })
        .where(eq(idempotencyKeys.id, insertedClaim.id));

      return responseBody;
    });
  }

  async listCustomerOrders(tenantId: string, customerId: string, limit: number) {
    const items = await this.dbConn.db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        branchId: orders.branchId,
        fulfillmentMethod: orders.fulfillmentMethod,
        paymentMethod: orders.paymentMethod,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        currency: orders.currency,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId)))
      .orderBy(desc(orders.createdAt))
      .limit(limit);

    return { items };
  }

  async getCustomerOrder(tenantId: string, customerId: string, orderId: string) {
    const [order] = await this.dbConn.db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.tenantId, tenantId),
          eq(orders.customerId, customerId),
        ),
      )
      .limit(1);

    if (!order) {
      throw DomainError.notFound('Order not found.');
    }

    const items = await this.dbConn.db
      .select({
        id: orderItems.id,
        branchProductId: orderItems.branchProductId,
        productName: orderItems.productName,
        variantName: orderItems.variantName,
        sku: orderItems.sku,
        quantity: orderItems.quantity,
        unitPriceMinor: orderItems.unitPriceMinor,
        discountMinor: orderItems.discountMinor,
        taxMinor: orderItems.taxMinor,
        lineTotalMinor: orderItems.lineTotalMinor,
      })
      .from(orderItems)
      .where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, order.id)));

    return { order, items };
  }

  private computeRequestHash(input: CheckoutRequest): string {
    const canonical = JSON.stringify({
      cartId: input.cartId,
      expectedVersion: input.expectedVersion,
      fulfillmentMethod: input.fulfillmentMethod,
      paymentMethod: input.paymentMethod,
      pickupBranchId: input.pickupBranchId ?? null,
      notes: input.notes ?? null,
    });
    return createHash('sha256').update(canonical).digest('hex');
  }
}
