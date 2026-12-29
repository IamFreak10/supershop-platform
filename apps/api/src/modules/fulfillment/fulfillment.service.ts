import { createHash, randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type {
  MerchantOrdersQuery,
  OrderTransitionRequest,
  OrderStatus,
} from '@supershop/contracts';
import {
  and,
  asc,
  desc,
  eq,
  orderItems,
  orders,
  orderStatusHistory,
  sql,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { AuditService } from '../audit/audit.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import {
  NotificationsService,
  type CreatedOrderNotification,
} from '../notifications/notifications.service';
import type { TenantContext } from '../tenancy/tenancy.types';

export const FULFILLMENT_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['ready_for_pickup', 'dispatched'],
  ready_for_pickup: ['completed'],
  dispatched: ['completed'],
  completed: [],
  cancelled: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return FULFILLMENT_TRANSITIONS[from].includes(to);
}

@Injectable()
export class FulfillmentService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listOrders(context: TenantContext, branchId: string, query: MerchantOrdersQuery) {
    const filters = [eq(orders.tenantId, context.tenantId), eq(orders.branchId, branchId)];
    if (query.status) filters.push(eq(orders.status, query.status));
    const items = await this.dbConn.db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        customerId: orders.customerId,
        fulfillmentMethod: orders.fulfillmentMethod,
        paymentMethod: orders.paymentMethod,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        currency: orders.currency,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      })
      .from(orders)
      .where(and(...filters))
      .orderBy(desc(orders.createdAt))
      .limit(query.limit);
    return { items };
  }

  async getOrder(context: TenantContext, branchId: string, orderId: string) {
    const [order] = await this.dbConn.db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.tenantId, context.tenantId),
          eq(orders.branchId, branchId),
        ),
      )
      .limit(1);
    if (!order) throw DomainError.notFound('Order not found.');

    const [items, history] = await Promise.all([
      this.dbConn.db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.tenantId, context.tenantId), eq(orderItems.orderId, order.id))),
      this.dbConn.db
        .select()
        .from(orderStatusHistory)
        .where(
          and(
            eq(orderStatusHistory.tenantId, context.tenantId),
            eq(orderStatusHistory.orderId, order.id),
          ),
        )
        .orderBy(asc(orderStatusHistory.createdAt)),
    ]);
    return { order, items, history };
  }

  async transition(
    context: TenantContext,
    branchId: string,
    orderId: string,
    input: OrderTransitionRequest,
    ipAddress?: string,
  ) {
    let createdNotification: CreatedOrderNotification | null = null;
    const result = await this.dbConn.db.transaction(async (tx) => {
      const locked = await tx.execute<{
        id: string;
        tenant_id: string;
        branch_id: string;
        customer_id: string;
        order_number: string;
        status: OrderStatus;
        fulfillment_method: 'delivery' | 'pickup';
        handover_code_hash: string | null;
        handover_code_expires_at: Date | string | null;
        handover_code_used_at: Date | string | null;
      }>(sql`SELECT id, tenant_id, branch_id, customer_id, order_number, status, fulfillment_method, handover_code_hash, handover_code_expires_at, handover_code_used_at
          FROM orders WHERE id = ${orderId} AND tenant_id = ${context.tenantId} AND branch_id = ${branchId} FOR UPDATE`);
      const order = locked.rows[0];
      if (!order) throw DomainError.notFound('Order not found.');

      const nextStatus = input.status as OrderStatus;
      if (!canTransitionOrder(order.status, nextStatus)) {
        throw DomainError.conflict(`Order cannot move from ${order.status} to ${nextStatus}.`);
      }
      if (nextStatus === 'dispatched' && order.fulfillment_method !== 'delivery') {
        throw DomainError.badRequest('Pickup orders cannot be dispatched.');
      }
      if (nextStatus === 'ready_for_pickup' && order.fulfillment_method !== 'pickup') {
        throw DomainError.badRequest('Delivery orders cannot be marked ready for pickup.');
      }

      const now = new Date();
      const requiresHandover = nextStatus === 'ready_for_pickup' || nextStatus === 'dispatched';
      if (nextStatus === 'completed') {
        if (
          !input.handoverCode ||
          !order.handover_code_hash ||
          !order.handover_code_expires_at ||
          order.handover_code_used_at
        ) {
          throw DomainError.badRequest('A valid handover code is required.');
        }
        if (new Date(order.handover_code_expires_at).getTime() <= now.getTime()) {
          throw DomainError.conflict('The handover code has expired.');
        }
        if (this.hashCode(input.handoverCode) !== order.handover_code_hash) {
          throw DomainError.badRequest('Invalid handover code.');
        }
      }

      let handoverCode: string | undefined;
      const update: Record<string, unknown> = { status: nextStatus, updatedAt: now };
      if (requiresHandover) {
        handoverCode = randomInt(100000, 1000000).toString();
        update.handoverCodeHash = this.hashCode(handoverCode);
        update.handoverCodeExpiresAt = new Date(now.getTime() + 30 * 60 * 1000);
        update.handoverCodeUsedAt = null;
      }
      if (nextStatus === 'completed') update.handoverCodeUsedAt = now;

      await tx
        .update(orders)
        .set(update)
        .where(and(eq(orders.id, orderId), eq(orders.tenantId, context.tenantId)));
      await tx.insert(orderStatusHistory).values({
        tenantId: context.tenantId,
        orderId,
        fromStatus: order.status,
        toStatus: nextStatus,
        actorUserId: context.userId,
        reason: input.reason ?? null,
      });
      await this.auditService.record(
        {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          action: 'order.status_transition',
          entityType: 'order',
          entityId: orderId,
          beforeData: { status: order.status },
          afterData: { status: nextStatus, reason: input.reason ?? null },
          ipAddress,
        },
        tx as Database,
      );
      createdNotification = await this.notificationsService.createOrderStatusNotification(tx, {
        tenantId: context.tenantId,
        userId: order.customer_id,
        orderId,
        orderNumber: order.order_number,
        status: nextStatus,
        fulfillmentMethod: order.fulfillment_method,
      });

      return {
        orderId,
        status: nextStatus,
        handoverCode,
        handoverCodeExpiresAt: requiresHandover ? update.handoverCodeExpiresAt : undefined,
      };
    });

    if (createdNotification) {
      await this.notificationsService.dispatchPushForNotification(createdNotification);
    }

    return result;
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
