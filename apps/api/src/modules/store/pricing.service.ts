import { Injectable } from '@nestjs/common';
import {
  and,
  branchProducts,
  eq,
  inArray,
  products,
  productVariants,
  type Database,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { toMilliUnits } from '../inventory/inventory-math';

type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export function decimalPriceToMinor(value: string): number {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw DomainError.badRequest(`Invalid price value: ${value}`);
  }
  const [wholePart = '0', fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const minor = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw DomainError.badRequest(`Price out of safe integer range: ${value}`);
  }
  return minor;
}

export function computeLineTotalMinor(unitPriceMinor: number, quantityDecimal: string): number {
  const qtyMilli = BigInt(toMilliUnits(quantityDecimal));
  const total = (BigInt(unitPriceMinor) * qtyMilli + 500n) / 1000n;
  const asNumber = Number(total);
  if (!Number.isSafeInteger(asNumber) || asNumber < 0) {
    throw DomainError.badRequest('Calculated line total exceeds safe integer range.');
  }
  return asNumber;
}

export interface PricedLineItem {
  branchProductId: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: string;
  unitPriceMinor: number;
  discountMinor: number;
  taxMinor: number;
  lineTotalMinor: number;
}

export interface ServerQuote {
  cartId: string;
  branchId: string;
  cartVersion: number;
  currency: string;
  items: PricedLineItem[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
}

@Injectable()
export class PricingService {
  async calculateCartQuote(
    db: DbExecutor,
    params: {
      tenantId: string;
      branchId: string;
      cartId: string;
      cartVersion: number;
      cartItems: Array<{ branchProductId: string; quantity: string }>;
    },
  ): Promise<ServerQuote> {
    const { tenantId, branchId, cartId, cartVersion, cartItems } = params;
    if (cartItems.length === 0) {
      throw DomainError.badRequest('Cart is empty.');
    }

    const bpIds = cartItems.map((item) => item.branchProductId);
    const catalogRows = await db
      .select({
        branchProductId: branchProducts.id,
        branchId: branchProducts.branchId,
        sellingPrice: branchProducts.sellingPrice,
        isAvailable: branchProducts.isAvailable,
        isSellable: branchProducts.isSellable,
        productName: products.name,
        variantName: productVariants.variantName,
        sku: productVariants.sku,
      })
      .from(branchProducts)
      .innerJoin(
        products,
        and(eq(products.id, branchProducts.productId), eq(products.tenantId, tenantId)),
      )
      .leftJoin(
        productVariants,
        and(
          eq(productVariants.id, branchProducts.variantId),
          eq(productVariants.tenantId, tenantId),
        ),
      )
      .where(
        and(
          eq(branchProducts.tenantId, tenantId),
          eq(branchProducts.branchId, branchId),
          inArray(branchProducts.id, bpIds),
        ),
      );

    const byBpId = new Map(catalogRows.map((row) => [row.branchProductId, row]));

    let subtotalMinor = 0;
    const items: PricedLineItem[] = cartItems.map((cartItem) => {
      const row = byBpId.get(cartItem.branchProductId);
      if (!row) {
        throw DomainError.notFound('One or more cart items do not belong to this branch.');
      }
      if (!row.isAvailable || !row.isSellable) {
        throw DomainError.conflict(`Product "${row.productName}" is currently unavailable.`);
      }

      const unitPriceMinor = decimalPriceToMinor(row.sellingPrice);
      const lineTotalMinor = computeLineTotalMinor(unitPriceMinor, cartItem.quantity);
      subtotalMinor += lineTotalMinor;

      return {
        branchProductId: cartItem.branchProductId,
        productName: row.productName,
        variantName: row.variantName ?? null,
        sku: row.sku ?? null,
        quantity: cartItem.quantity,
        unitPriceMinor,
        discountMinor: 0,
        taxMinor: 0,
        lineTotalMinor,
      };
    });

    const discountMinor = 0;
    const taxMinor = 0;
    const deliveryFeeMinor = 0;
    const totalMinor = subtotalMinor - discountMinor + taxMinor + deliveryFeeMinor;

    if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
      throw DomainError.badRequest('Calculated order total is invalid.');
    }

    return {
      cartId,
      branchId,
      cartVersion,
      currency: 'BDT',
      items,
      subtotalMinor,
      discountMinor,
      taxMinor,
      deliveryFeeMinor,
      totalMinor,
    };
  }
}
