import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  NotificationsQuery,
  OrderStatus,
  RegisterPushTokenRequest,
} from '@supershop/contracts';
import {
  and,
  desc,
  eq,
  isNull,
  notifications,
  pushDeviceTokens,
  sql,
  type Database,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import { PUSH_ADAPTER, type PushAdapter } from './push-adapter.interface';

type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export interface OrderNotificationDraft {
  type: string;
  title: string;
  body: string;
}

export function buildOrderNotificationCopy(
  status: OrderStatus,
  orderNumber: string,
  fulfillmentMethod: 'delivery' | 'pickup',
): OrderNotificationDraft {
  switch (status) {
    case 'pending':
      return {
        type: 'order.placed',
        title: `Order #${orderNumber} received`,
        body: 'Your order was sent to the store and is waiting for confirmation.',
      };
    case 'confirmed':
      return {
        type: 'order.confirmed',
        title: `Order #${orderNumber} confirmed`,
        body: 'The store accepted your order and will start preparing it shortly.',
      };
    case 'processing':
      return {
        type: 'order.processing',
        title: `Preparing order #${orderNumber}`,
        body: 'Staff are picking and packing your items now.',
      };
    case 'ready_for_pickup':
      return {
        type: 'order.ready_for_pickup',
        title: `Order #${orderNumber} ready for pickup`,
        body: 'Your order is packed and ready. Confirm with your handover code at the branch.',
      };
    case 'dispatched':
      return {
        type: 'order.dispatched',
        title: `Order #${orderNumber} out for delivery`,
        body: 'Your order is on the way. Confirm handover with the code from the store.',
      };
    case 'completed':
      return {
        type: 'order.completed',
        title: `Order #${orderNumber} completed`,
        body:
          fulfillmentMethod === 'pickup'
            ? 'Thanks for picking up your order.'
            : 'Your order has been delivered and handed over.',
      };
    case 'cancelled':
      return {
        type: 'order.cancelled',
        title: `Order #${orderNumber} cancelled`,
        body: 'This order was cancelled. Contact the store if you have any questions.',
      };
  }
}

export interface CreatedOrderNotification {
  id: string;
  tenantId: string;
  userId: string;
  orderId: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(PUSH_ADAPTER) private readonly pushAdapter: PushAdapter,
  ) {}

  async createOrderStatusNotification(
    tx: DbExecutor,
    params: {
      tenantId: string;
      userId: string;
      orderId: string;
      orderNumber: string;
      status: OrderStatus;
      fulfillmentMethod: 'delivery' | 'pickup';
    },
  ): Promise<CreatedOrderNotification> {
    const copy = buildOrderNotificationCopy(
      params.status,
      params.orderNumber,
      params.fulfillmentMethod,
    );
    const data: Record<string, unknown> = {
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      status: params.status,
      fulfillmentMethod: params.fulfillmentMethod,
    };

    const [created] = await tx
      .insert(notifications)
      .values({
        tenantId: params.tenantId,
        userId: params.userId,
        orderId: params.orderId,
        type: copy.type,
        title: copy.title,
        body: copy.body,
        data,
      })
      .returning({
        id: notifications.id,
        tenantId: notifications.tenantId,
        userId: notifications.userId,
        orderId: notifications.orderId,
        type: notifications.type,
        title: notifications.title,
        body: notifications.body,
        data: notifications.data,
      });

    if (!created) {
      throw new Error('Failed to create order notification.');
    }

    return {
      ...created,
      orderId: params.orderId,
    };
  }

  async dispatchPushForNotification(notification: CreatedOrderNotification): Promise<void> {
    try {
      const tokens = await this.dbConn.db
        .select({
          token: pushDeviceTokens.token,
          platform: pushDeviceTokens.platform,
        })
        .from(pushDeviceTokens)
        .where(
          and(
            eq(pushDeviceTokens.tenantId, notification.tenantId),
            eq(pushDeviceTokens.userId, notification.userId),
            eq(pushDeviceTokens.isActive, true),
          ),
        );

      if (tokens.length === 0) {
        return;
      }

      await this.pushAdapter.send(
        tokens.map((device) => ({
          token: device.token,
          platform: device.platform,
          title: notification.title,
          body: notification.body,
          data: {
            notificationId: notification.id,
            ...notification.data,
          },
        })),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`Push dispatch failed (${reason}) for notification ${notification.id}.`);
    }
  }

  async listForUser(tenantId: string, userId: string, query: NotificationsQuery) {
    const conditions = [eq(notifications.tenantId, tenantId), eq(notifications.userId, userId)];
    if (query.unreadOnly) {
      conditions.push(isNull(notifications.readAt));
    }

    const [items, unreadRows] = await Promise.all([
      this.dbConn.db
        .select({
          id: notifications.id,
          orderId: notifications.orderId,
          type: notifications.type,
          title: notifications.title,
          body: notifications.body,
          data: notifications.data,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(and(...conditions))
        .orderBy(desc(notifications.createdAt))
        .limit(query.limit),
      this.dbConn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.tenantId, tenantId),
            eq(notifications.userId, userId),
            isNull(notifications.readAt),
          ),
        ),
    ]);

    return {
      items,
      unreadCount: unreadRows[0]?.count ?? 0,
    };
  }

  async markRead(tenantId: string, userId: string, notificationId: string) {
    const [existing] = await this.dbConn.db
      .select({
        id: notifications.id,
        readAt: notifications.readAt,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.tenantId, tenantId),
          eq(notifications.userId, userId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw DomainError.notFound('Notification not found.');
    }

    if (existing.readAt) {
      return { id: existing.id, readAt: existing.readAt };
    }

    const now = new Date();
    await this.dbConn.db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.tenantId, tenantId),
          eq(notifications.userId, userId),
        ),
      );

    return { id: existing.id, readAt: now };
  }

  async markAllRead(tenantId: string, userId: string) {
    const now = new Date();
    const updated = await this.dbConn.db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.tenantId, tenantId),
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id });

    return { updatedCount: updated.length };
  }

  async registerPushToken(tenantId: string, userId: string, input: RegisterPushTokenRequest) {
    const now = new Date();
    const saved = await this.dbConn.db.transaction(async (tx) => {
      // Prevent shared-device cross-account push leaks if a previous user did not unregister.
      await tx
        .update(pushDeviceTokens)
        .set({ isActive: false, updatedAt: now })
        .where(
          and(
            eq(pushDeviceTokens.token, input.token),
            eq(pushDeviceTokens.isActive, true),
            sql`NOT (${pushDeviceTokens.tenantId} = ${tenantId} AND ${pushDeviceTokens.userId} = ${userId})`,
          ),
        );

      const [row] = await tx
        .insert(pushDeviceTokens)
        .values({
          tenantId,
          userId,
          token: input.token,
          platform: input.platform,
          deviceLabel: input.deviceLabel ?? null,
          isActive: true,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [pushDeviceTokens.tenantId, pushDeviceTokens.userId, pushDeviceTokens.token],
          set: {
            platform: input.platform,
            deviceLabel: input.deviceLabel ?? null,
            isActive: true,
            updatedAt: now,
          },
        })
        .returning({
          id: pushDeviceTokens.id,
          platform: pushDeviceTokens.platform,
          deviceLabel: pushDeviceTokens.deviceLabel,
          isActive: pushDeviceTokens.isActive,
          updatedAt: pushDeviceTokens.updatedAt,
        });

      return row;
    });

    if (!saved) {
      throw new Error('Failed to register push token.');
    }

    return saved;
  }

  async unregisterPushToken(tenantId: string, userId: string, token: string) {
    const [updated] = await this.dbConn.db
      .update(pushDeviceTokens)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(pushDeviceTokens.tenantId, tenantId),
          eq(pushDeviceTokens.userId, userId),
          eq(pushDeviceTokens.token, token),
        ),
      )
      .returning({ id: pushDeviceTokens.id });

    return { removed: Boolean(updated) };
  }
}
