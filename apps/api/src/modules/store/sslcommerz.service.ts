import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { and, eq, payments, orders, users, type DatabaseConnection } from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { APP_ENV } from '../config/config.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import {
  SslcommerzGateway,
  type SslcommerzInitPayload,
  type SslcommerzSession,
  type SslcommerzValidation,
} from './sslcommerz.gateway';

type SessionPreparation =
  | {
      reuse: true;
      orderId: string;
      transactionId: string;
      paymentUrl: string;
    }
  | {
      reuse: false;
      paymentId: string;
      orderId: string;
      transactionId: string;
      payload: SslcommerzInitPayload;
    };

interface PaymentLookup {
  payment: typeof payments.$inferSelect;
  orderId: string;
  totalMinor: number;
  currency: string;
}

@Injectable()
export class SslcommerzService {
  private readonly gateway: SslcommerzGateway | null;
  private readonly callbackBaseUrl: string | null;

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {
    this.gateway =
      env.SSLCOMMERZ_DRIVER === 'sandbox' &&
      env.SSLCOMMERZ_STORE_ID &&
      env.SSLCOMMERZ_STORE_PASSWORD
        ? new SslcommerzGateway(env.SSLCOMMERZ_STORE_ID, env.SSLCOMMERZ_STORE_PASSWORD)
        : null;
    this.callbackBaseUrl = env.SSLCOMMERZ_CALLBACK_BASE_URL?.replace(/\/+$/, '') ?? null;
  }

  isSandboxEnabled(): boolean {
    return this.gateway !== null && this.callbackBaseUrl !== null;
  }

  async createPaymentSession(tenantId: string, customerId: string, orderId: string) {
    const gateway = this.requireSandbox();
    const callbackBaseUrl = this.callbackBaseUrl;
    if (!callbackBaseUrl) {
      throw new DomainError(
        503,
        'SERVICE_UNAVAILABLE',
        'SSLCommerz sandbox payments are not configured.',
      );
    }
    const preparation = await this.dbConn.db.transaction<SessionPreparation>(async (tx) => {
      const [record] = await tx
        .select({
          order: orders,
          customerName: users.displayName,
          customerEmail: users.email,
          customerPhone: users.phone,
        })
        .from(orders)
        .innerJoin(users, eq(orders.customerId, users.id))
        .where(
          and(
            eq(orders.id, orderId),
            eq(orders.tenantId, tenantId),
            eq(orders.customerId, customerId),
          ),
        )
        .limit(1)
        .for('update');

      if (!record) throw DomainError.notFound('Order not found.');
      if (record.order.paymentMethod !== 'sslcommerz_sandbox') {
        throw DomainError.badRequest('This order is not configured for SSLCommerz sandbox.');
      }
      if (record.order.status !== 'pending' || record.order.paymentStatus === 'paid') {
        throw DomainError.conflict('This order cannot start a new payment.');
      }
      if (!record.customerPhone?.trim()) {
        throw DomainError.badRequest('A phone number is required for SSLCommerz sandbox checkout.');
      }
      if (record.order.currency !== 'BDT' || record.order.totalMinor < 1000) {
        throw DomainError.badRequest('SSLCommerz sandbox requires a BDT total of at least ৳10.00.');
      }
      if (record.order.totalMinor > 50_000_000) {
        throw DomainError.badRequest('SSLCommerz sandbox transaction exceeds ৳500,000.00.');
      }

      const [recent] = await tx
        .select({
          id: payments.id,
          transactionId: payments.transactionId,
          gatewayUrl: payments.gatewayUrl,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            eq(payments.orderId, orderId),
            eq(payments.provider, 'sslcommerz_sandbox'),
            eq(payments.status, 'pending'),
          ),
        )
        .limit(1);
      if (recent?.gatewayUrl) {
        return {
          reuse: true,
          orderId,
          transactionId: recent.transactionId,
          paymentUrl: recent.gatewayUrl,
        };
      }
      if (recent && Date.now() - recent.createdAt.getTime() < 30_000) {
        throw DomainError.conflict(
          'SSLCommerz sandbox session is still being created. Retry shortly.',
        );
      }
      if (recent) {
        await tx
          .update(payments)
          .set({ status: 'failed', updatedAt: new Date() })
          .where(eq(payments.id, recent.id));
      }

      const transactionId = `SS${randomBytes(13).toString('hex')}`;
      const [payment] = await tx
        .insert(payments)
        .values({
          tenantId,
          orderId,
          customerId,
          provider: 'sslcommerz_sandbox',
          transactionId,
          amountMinor: record.order.totalMinor,
          currency: record.order.currency,
        })
        .returning();
      if (!payment) throw new Error('Failed to create SSLCommerz payment record.');

      const callbackPath = `${callbackBaseUrl}/api/v1/payments/sslcommerz`;
      return {
        reuse: false,
        paymentId: payment.id,
        orderId,
        transactionId,
        payload: {
          total_amount: (record.order.totalMinor / 100).toFixed(2),
          currency: record.order.currency,
          tran_id: transactionId,
          product_category: 'groceries',
          product_name: `SuperShop order ${record.order.orderNumber}`,
          product_profile: 'physical-goods',
          emi_option: '0',
          success_url: `${callbackPath}/success`,
          fail_url: `${callbackPath}/fail`,
          cancel_url: `${callbackPath}/cancel`,
          ipn_url: `${callbackPath}/ipn`,
          shipping_method: record.order.fulfillmentMethod === 'delivery' ? 'YES' : 'NO',
          cus_name: record.customerName.slice(0, 50),
          cus_email: (record.customerEmail ?? `${customerId}@example.test`).slice(0, 50),
          cus_phone: record.customerPhone.slice(0, 20),
          cus_add1: 'N/A',
          cus_city: 'Dhaka',
          cus_postcode: '1200',
          cus_country: 'Bangladesh',
          value_a: orderId,
        },
      };
    });
    if (preparation.reuse) {
      return {
        orderId: preparation.orderId,
        transactionId: preparation.transactionId,
        paymentUrl: preparation.paymentUrl,
      };
    }

    let session: SslcommerzSession;
    try {
      session = await gateway.createSession(preparation.payload);
    } catch {
      await this.dbConn.db
        .update(payments)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(eq(payments.id, preparation.paymentId));
      throw new DomainError(
        503,
        'SERVICE_UNAVAILABLE',
        'SSLCommerz sandbox is unavailable. Retry payment from your order.',
      );
    }
    await this.dbConn.db
      .update(payments)
      .set({
        sessionKey: session.sessionkey ?? null,
        gatewayUrl: session.GatewayPageURL,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, preparation.paymentId));
    return {
      orderId: preparation.orderId,
      transactionId: preparation.transactionId,
      paymentUrl: session.GatewayPageURL,
    };
  }

  async processCallback(
    transactionId: string,
    result: 'success' | 'fail' | 'cancel',
    validationId?: string,
  ): Promise<{ orderId: string; status: string }> {
    const paymentRecord = await this.findPayment(transactionId);
    if (!paymentRecord) throw DomainError.notFound('Payment transaction not found.');
    if (paymentRecord.payment.status === 'valid') {
      return { orderId: paymentRecord.orderId, status: 'success' };
    }

    if (result !== 'success') {
      const status = result === 'cancel' ? 'cancelled' : 'failed';
      const finalStatus = await this.updatePaymentStatus(paymentRecord.payment.id, status, [
        'pending',
      ]);
      return { orderId: paymentRecord.orderId, status: finalStatus };
    }

    if (!validationId) {
      throw DomainError.badRequest('SSLCommerz validation ID is required.');
    }
    const gateway = this.requireSandbox();
    let validation: SslcommerzValidation;
    try {
      validation = await gateway.validateTransaction(validationId);
    } catch {
      throw new DomainError(
        503,
        'SERVICE_UNAVAILABLE',
        'Could not validate the SSLCommerz sandbox transaction. It has not been marked paid.',
      );
    }

    const validatedAmountMinor = this.parseAmountMinor(validation.amount);
    const currency = validation.currency_type ?? validation.currency;
    const valid =
      ['VALID', 'VALIDATED'].includes(validation.status?.toUpperCase() ?? '') &&
      validation.tran_id === transactionId &&
      validation.val_id === validationId &&
      validatedAmountMinor === paymentRecord.totalMinor &&
      currency?.toUpperCase() === paymentRecord.currency;
    if (!valid) {
      const finalStatus = await this.updatePaymentStatus(
        paymentRecord.payment.id,
        'failed',
        ['pending'],
        validationId,
      );
      return { orderId: paymentRecord.orderId, status: finalStatus };
    }

    const rawRiskLevel = validation.risk_level;
    const parsedRiskLevel =
      rawRiskLevel === undefined
        ? 0
        : typeof rawRiskLevel === 'number'
          ? rawRiskLevel
          : /^\d+$/.test(rawRiskLevel)
            ? Number(rawRiskLevel)
            : Number.NaN;
    const riskLevel =
      Number.isSafeInteger(parsedRiskLevel) && parsedRiskLevel >= 0 ? parsedRiskLevel : 1;
    if (riskLevel !== 0) {
      const finalStatus = await this.updatePaymentStatus(
        paymentRecord.payment.id,
        'review',
        ['pending', 'failed', 'cancelled'],
        validationId,
        riskLevel,
      );
      return { orderId: paymentRecord.orderId, status: finalStatus };
    }

    const finalStatus = await this.dbConn.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ status: payments.status })
        .from(payments)
        .where(eq(payments.id, paymentRecord.payment.id))
        .for('update');
      if (locked?.status === 'valid') return 'success';
      if (!locked || !['pending', 'failed', 'cancelled'].includes(locked.status)) {
        return locked?.status ?? 'failed';
      }
      await tx
        .update(payments)
        .set({ status: 'valid', validationId, riskLevel, updatedAt: new Date() })
        .where(eq(payments.id, paymentRecord.payment.id));
      await tx
        .update(orders)
        .set({ paymentStatus: 'paid', updatedAt: new Date() })
        .where(
          and(
            eq(orders.id, paymentRecord.orderId),
            eq(orders.tenantId, paymentRecord.payment.tenantId),
            eq(orders.paymentStatus, 'unpaid'),
          ),
        );
      return 'success';
    });
    return { orderId: paymentRecord.orderId, status: finalStatus };
  }

  getReturnUrl(orderId: string, status: string): string {
    const returnUrl = new URL(this.env.SSLCOMMERZ_RETURN_URL);
    returnUrl.searchParams.set('sslcommerz', status);
    returnUrl.searchParams.set('orderId', orderId);
    return returnUrl.toString();
  }

  private async findPayment(transactionId: string): Promise<PaymentLookup | null> {
    const [record] = await this.dbConn.db
      .select({
        payment: payments,
        orderId: orders.id,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
      })
      .from(payments)
      .innerJoin(
        orders,
        and(eq(payments.orderId, orders.id), eq(payments.tenantId, orders.tenantId)),
      )
      .where(
        and(eq(payments.transactionId, transactionId), eq(payments.provider, 'sslcommerz_sandbox')),
      )
      .limit(1);
    return record ?? null;
  }

  private parseAmountMinor(amount: string | undefined): number | null {
    if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount)) return null;
    const [whole = '0', fraction = ''] = amount.split('.');
    const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return Number.isSafeInteger(minor) ? minor : null;
  }

  private async updatePaymentStatus(
    paymentId: string,
    status: 'failed' | 'cancelled' | 'review',
    allowedCurrentStatuses: string[],
    validationId?: string,
    riskLevel?: number,
  ): Promise<string> {
    return this.dbConn.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ status: payments.status })
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for('update');
      if (!current) return 'failed';
      if (current.status === 'valid') return 'success';
      if (!allowedCurrentStatuses.includes(current.status)) return current.status;
      await tx
        .update(payments)
        .set({ status, validationId, riskLevel, updatedAt: new Date() })
        .where(eq(payments.id, paymentId));
      return status;
    });
  }

  private requireSandbox(): SslcommerzGateway {
    if (!this.isSandboxEnabled() || !this.gateway) {
      throw new DomainError(
        503,
        'SERVICE_UNAVAILABLE',
        'SSLCommerz sandbox payments are not configured.',
      );
    }
    return this.gateway;
  }
}
