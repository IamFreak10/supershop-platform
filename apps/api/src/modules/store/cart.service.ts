import { Inject, Injectable } from '@nestjs/common';
import type { AddCartItemRequest, UpdateCartItemRequest } from '@supershop/contracts';
import {
  and,
  branches,
  branchProducts,
  cartItems,
  carts,
  eq,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { DATABASE_CONNECTION } from '../database/database.module';
import { fromMilliUnits, toMilliUnits } from '../inventory/inventory-math';

@Injectable()
export class CartService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection) {}

  async getActiveCart(tenantId: string, customerId: string, branchId: string) {
    await this.assertBranchInTenant(tenantId, branchId);

    const [cart] = await this.dbConn.db
      .select()
      .from(carts)
      .where(
        and(
          eq(carts.tenantId, tenantId),
          eq(carts.customerId, customerId),
          eq(carts.branchId, branchId),
          eq(carts.status, 'active'),
        ),
      )
      .limit(1);

    if (!cart) {
      return {
        id: null,
        branchId,
        status: 'active' as const,
        version: 0,
        items: [],
      };
    }

    const items = await this.dbConn.db
      .select({
        id: cartItems.id,
        branchProductId: cartItems.branchProductId,
        quantity: cartItems.quantity,
        createdAt: cartItems.createdAt,
        updatedAt: cartItems.updatedAt,
      })
      .from(cartItems)
      .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

    return {
      id: cart.id,
      branchId: cart.branchId,
      status: cart.status,
      version: cart.version,
      items,
    };
  }

  async addItem(tenantId: string, customerId: string, input: AddCartItemRequest) {
    const qtyMilli = toMilliUnits(input.quantity);
    const normalizedQty = fromMilliUnits(qtyMilli);

    return this.dbConn.db.transaction(async (tx) => {
      await this.assertBranchInTenant(tenantId, input.branchId);
      const [bp] = await tx
        .select({
          id: branchProducts.id,
          isAvailable: branchProducts.isAvailable,
          isSellable: branchProducts.isSellable,
        })
        .from(branchProducts)
        .where(
          and(
            eq(branchProducts.tenantId, tenantId),
            eq(branchProducts.branchId, input.branchId),
            eq(branchProducts.id, input.branchProductId),
          ),
        )
        .limit(1);

      if (!bp) {
        throw DomainError.notFound('Product not found in this branch.');
      }
      if (!bp.isAvailable || !bp.isSellable) {
        throw DomainError.conflict('Product is currently unavailable.');
      }

      let [cart] = await tx
        .select()
        .from(carts)
        .where(
          and(
            eq(carts.tenantId, tenantId),
            eq(carts.customerId, customerId),
            eq(carts.branchId, input.branchId),
            eq(carts.status, 'active'),
          ),
        )
        .limit(1);

      if (!cart) {
        const [created] = await tx
          .insert(carts)
          .values({
            tenantId,
            customerId,
            branchId: input.branchId,
            status: 'active',
            version: 1,
          })
          .returning();
        if (!created) throw new Error('Failed to create cart.');
        cart = created;
      } else if (input.expectedVersion !== undefined && cart.version !== input.expectedVersion) {
        throw DomainError.conflict('Cart has been modified. Please refresh and retry.');
      }

      const [existingItem] = await tx
        .select()
        .from(cartItems)
        .where(
          and(
            eq(cartItems.tenantId, tenantId),
            eq(cartItems.cartId, cart.id),
            eq(cartItems.branchProductId, input.branchProductId),
          ),
        )
        .limit(1);

      if (existingItem) {
        const nextQty = fromMilliUnits(toMilliUnits(existingItem.quantity) + qtyMilli);
        await tx
          .update(cartItems)
          .set({ quantity: nextQty, updatedAt: new Date() })
          .where(and(eq(cartItems.id, existingItem.id), eq(cartItems.tenantId, tenantId)));
      } else {
        await tx.insert(cartItems).values({
          tenantId,
          cartId: cart.id,
          branchId: input.branchId,
          branchProductId: input.branchProductId,
          quantity: normalizedQty,
        });
      }

      const [updatedCart] = await tx
        .update(carts)
        .set({ version: cart.version + 1, updatedAt: new Date() })
        .where(and(eq(carts.id, cart.id), eq(carts.tenantId, tenantId)))
        .returning();

      const items = await tx
        .select({
          id: cartItems.id,
          branchProductId: cartItems.branchProductId,
          quantity: cartItems.quantity,
          createdAt: cartItems.createdAt,
          updatedAt: cartItems.updatedAt,
        })
        .from(cartItems)
        .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

      return {
        id: updatedCart!.id,
        branchId: updatedCart!.branchId,
        status: updatedCart!.status,
        version: updatedCart!.version,
        items,
      };
    });
  }

  async updateItem(
    tenantId: string,
    customerId: string,
    itemId: string,
    input: UpdateCartItemRequest,
  ) {
    const normalizedQty = fromMilliUnits(toMilliUnits(input.quantity));

    return this.dbConn.db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.id, itemId), eq(cartItems.tenantId, tenantId)))
        .limit(1);

      if (!item) {
        throw DomainError.notFound('Cart item not found.');
      }

      const [cart] = await tx
        .select()
        .from(carts)
        .where(
          and(
            eq(carts.id, item.cartId),
            eq(carts.tenantId, tenantId),
            eq(carts.customerId, customerId),
            eq(carts.status, 'active'),
          ),
        )
        .limit(1);

      if (!cart) {
        throw DomainError.notFound('Active cart not found.');
      }
      if (cart.version !== input.expectedVersion) {
        throw DomainError.conflict('Cart has been modified. Please refresh and retry.');
      }

      await tx
        .update(cartItems)
        .set({ quantity: normalizedQty, updatedAt: new Date() })
        .where(and(eq(cartItems.id, item.id), eq(cartItems.tenantId, tenantId)));

      const [updatedCart] = await tx
        .update(carts)
        .set({ version: cart.version + 1, updatedAt: new Date() })
        .where(and(eq(carts.id, cart.id), eq(carts.tenantId, tenantId)))
        .returning();

      const items = await tx
        .select({
          id: cartItems.id,
          branchProductId: cartItems.branchProductId,
          quantity: cartItems.quantity,
          createdAt: cartItems.createdAt,
          updatedAt: cartItems.updatedAt,
        })
        .from(cartItems)
        .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

      return {
        id: updatedCart!.id,
        branchId: updatedCart!.branchId,
        status: updatedCart!.status,
        version: updatedCart!.version,
        items,
      };
    });
  }

  async removeItem(
    tenantId: string,
    customerId: string,
    itemId: string,
    expectedVersion: number,
  ) {
    return this.dbConn.db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(cartItems)
        .where(and(eq(cartItems.id, itemId), eq(cartItems.tenantId, tenantId)))
        .limit(1);

      if (!item) {
        throw DomainError.notFound('Cart item not found.');
      }

      const [cart] = await tx
        .select()
        .from(carts)
        .where(
          and(
            eq(carts.id, item.cartId),
            eq(carts.tenantId, tenantId),
            eq(carts.customerId, customerId),
            eq(carts.status, 'active'),
          ),
        )
        .limit(1);

      if (!cart) {
        throw DomainError.notFound('Active cart not found.');
      }
      if (cart.version !== expectedVersion) {
        throw DomainError.conflict('Cart has been modified. Please refresh and retry.');
      }

      await tx
        .delete(cartItems)
        .where(and(eq(cartItems.id, item.id), eq(cartItems.tenantId, tenantId)));

      const [updatedCart] = await tx
        .update(carts)
        .set({ version: cart.version + 1, updatedAt: new Date() })
        .where(and(eq(carts.id, cart.id), eq(carts.tenantId, tenantId)))
        .returning();

      const items = await tx
        .select({
          id: cartItems.id,
          branchProductId: cartItems.branchProductId,
          quantity: cartItems.quantity,
          createdAt: cartItems.createdAt,
          updatedAt: cartItems.updatedAt,
        })
        .from(cartItems)
        .where(and(eq(cartItems.tenantId, tenantId), eq(cartItems.cartId, cart.id)));

      return {
        id: updatedCart!.id,
        branchId: updatedCart!.branchId,
        status: updatedCart!.status,
        version: updatedCart!.version,
        items,
      };
    });
  }

  private async assertBranchInTenant(tenantId: string, branchId: string) {
    const [branch] = await this.dbConn.db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, branchId), eq(branches.tenantId, tenantId)))
      .limit(1);

    if (!branch) {
      throw DomainError.notFound('Branch not found.');
    }
  }
}
