import { Inject, Injectable } from '@nestjs/common';
import type { AddSavedListItemRequest, CreateSavedListRequest } from '@supershop/contracts';
import {
  and,
  branches,
  branchProducts,
  eq,
  orderItems,
  orders,
  savedListItems,
  savedLists,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import { CartService } from './cart.service';

@Injectable()
export class RetentionService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly cartService: CartService,
  ) {}

  async listSavedLists(tenantId: string, customerId: string) {
    const lists = await this.dbConn.db
      .select()
      .from(savedLists)
      .where(and(eq(savedLists.tenantId, tenantId), eq(savedLists.customerId, customerId)));

    const items = await this.dbConn.db
      .select({
        id: savedListItems.id,
        savedListId: savedListItems.savedListId,
        branchProductId: savedListItems.branchProductId,
        quantity: savedListItems.quantity,
      })
      .from(savedListItems)
      .where(eq(savedListItems.tenantId, tenantId));

    const allowedListIds = new Set(lists.map((list) => list.id));
    const itemsByList = new Map<string, Array<(typeof items)[number]>>();
    for (const item of items) {
      if (!allowedListIds.has(item.savedListId)) continue;
      const current = itemsByList.get(item.savedListId) ?? [];
      current.push(item);
      itemsByList.set(item.savedListId, current);
    }

    return {
      items: lists.map((list) => ({
        id: list.id,
        branchId: list.branchId,
        name: list.name,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
        items: itemsByList.get(list.id) ?? [],
      })),
    };
  }

  async createSavedList(tenantId: string, customerId: string, input: CreateSavedListRequest) {
    await this.assertBranchInTenant(tenantId, input.branchId);
    const [created] = await this.dbConn.db
      .insert(savedLists)
      .values({
        tenantId,
        customerId,
        branchId: input.branchId,
        name: input.name,
      })
      .returning();
    if (!created) throw new Error('Failed to create saved list.');
    return { id: created.id, branchId: created.branchId, name: created.name, items: [] };
  }

  async deleteSavedList(tenantId: string, customerId: string, listId: string) {
    await this.getOwnedList(tenantId, customerId, listId);
    await this.dbConn.db
      .delete(savedLists)
      .where(and(eq(savedLists.id, listId), eq(savedLists.tenantId, tenantId)));
    return { deleted: true };
  }

  async addSavedListItem(
    tenantId: string,
    customerId: string,
    listId: string,
    input: AddSavedListItemRequest,
  ) {
    const list = await this.getOwnedList(tenantId, customerId, listId);
    await this.assertBranchProductAvailable(tenantId, list.branchId, input.branchProductId);

    const [saved] = await this.dbConn.db
      .insert(savedListItems)
      .values({
        tenantId,
        savedListId: list.id,
        branchProductId: input.branchProductId,
        quantity: input.quantity,
      })
      .onConflictDoUpdate({
        target: [savedListItems.savedListId, savedListItems.branchProductId],
        set: { quantity: input.quantity, updatedAt: new Date() },
      })
      .returning();
    if (!saved) throw new Error('Failed to save list item.');
    return saved;
  }

  async deleteSavedListItem(tenantId: string, customerId: string, listId: string, itemId: string) {
    await this.getOwnedList(tenantId, customerId, listId);
    await this.dbConn.db
      .delete(savedListItems)
      .where(
        and(
          eq(savedListItems.id, itemId),
          eq(savedListItems.savedListId, listId),
          eq(savedListItems.tenantId, tenantId),
        ),
      );
    return { deleted: true };
  }

  async addSavedListToCart(tenantId: string, customerId: string, listId: string) {
    const list = await this.getOwnedList(tenantId, customerId, listId);
    const items = await this.dbConn.db
      .select()
      .from(savedListItems)
      .where(and(eq(savedListItems.tenantId, tenantId), eq(savedListItems.savedListId, list.id)));

    let cart;
    let addedCount = 0;
    const skipped: Array<{ branchProductId: string; reason: string }> = [];
    for (const item of items) {
      const availability = await this.getBranchProductAvailability(
        tenantId,
        list.branchId,
        item.branchProductId,
      );
      if (!availability.available) {
        skipped.push({ branchProductId: item.branchProductId, reason: availability.reason });
        continue;
      }
      cart = await this.cartService.addItem(tenantId, customerId, {
        branchId: list.branchId,
        branchProductId: item.branchProductId,
        quantity: item.quantity,
      });
      addedCount += 1;
    }

    if (!cart) {
      cart = await this.cartService.getActiveCart(tenantId, customerId, list.branchId);
    }
    return { cart, addedCount, skipped };
  }

  async reorderOrder(tenantId: string, customerId: string, orderId: string) {
    const [order] = await this.dbConn.db
      .select({ id: orders.id, branchId: orders.branchId })
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.tenantId, tenantId),
          eq(orders.customerId, customerId),
        ),
      );
    if (!order) throw DomainError.notFound('Order not found.');

    const items = await this.dbConn.db
      .select({
        branchProductId: orderItems.branchProductId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, order.id)));

    let cart;
    let addedCount = 0;
    const skipped: Array<{ branchProductId: string; reason: string }> = [];
    for (const item of items) {
      const availability = await this.getBranchProductAvailability(
        tenantId,
        order.branchId,
        item.branchProductId,
      );
      if (!availability.available) {
        skipped.push({ branchProductId: item.branchProductId, reason: availability.reason });
        continue;
      }
      cart = await this.cartService.addItem(tenantId, customerId, {
        branchId: order.branchId,
        branchProductId: item.branchProductId,
        quantity: item.quantity,
      });
      addedCount += 1;
    }

    if (!cart) {
      cart = await this.cartService.getActiveCart(tenantId, customerId, order.branchId);
    }
    return { orderId: order.id, cart, addedCount, skipped };
  }

  private async getOwnedList(tenantId: string, customerId: string, listId: string) {
    const [list] = await this.dbConn.db
      .select()
      .from(savedLists)
      .where(
        and(
          eq(savedLists.id, listId),
          eq(savedLists.tenantId, tenantId),
          eq(savedLists.customerId, customerId),
        ),
      );
    if (!list) throw DomainError.notFound('Saved list not found.');
    return list;
  }

  private async assertBranchInTenant(tenantId: string, branchId: string) {
    const [branch] = await this.dbConn.db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, tenantId)));
    if (!branch) throw DomainError.notFound('Branch not found.');
  }

  private async assertBranchProductAvailable(
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ) {
    const availability = await this.getBranchProductAvailability(
      tenantId,
      branchId,
      branchProductId,
    );
    if (!availability.available) {
      throw DomainError.conflict(availability.reason);
    }
  }

  private async getBranchProductAvailability(
    tenantId: string,
    branchId: string,
    branchProductId: string,
  ) {
    const [branchProduct] = await this.dbConn.db
      .select({
        id: branchProducts.id,
        isAvailable: branchProducts.isAvailable,
        isSellable: branchProducts.isSellable,
      })
      .from(branchProducts)
      .where(
        and(
          eq(branchProducts.tenantId, tenantId),
          eq(branchProducts.branchId, branchId),
          eq(branchProducts.id, branchProductId),
        ),
      );
    if (!branchProduct) {
      return { available: false, reason: 'Product not found in this branch.' };
    }
    if (!branchProduct.isAvailable || !branchProduct.isSellable) {
      return { available: false, reason: 'Product is currently unavailable.' };
    }
    return { available: true, reason: '' };
  }
}
