import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  addCartItemRequestSchema,
  checkoutQuoteRequestSchema,
  checkoutRequestSchema,
  getCartQuerySchema,
  idempotencyKeySchema,
  removeCartItemQuerySchema,
  storeOrdersQuerySchema,
  updateCartItemRequestSchema,
  uuidSchema,
  type AddCartItemRequest,
  type CheckoutQuoteRequest,
  type CheckoutRequest,
  type GetCartQuery,
  type RemoveCartItemQuery,
  type StoreOrdersQuery,
  type UpdateCartItemRequest,
} from '@supershop/contracts';
import { eq, tenants, type DatabaseConnection } from '@supershop/database';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { DATABASE_CONNECTION } from '../database/database.module';
import { AuthGuard } from '../identity/auth.guard';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';

@Controller('store')
@UseGuards(AuthGuard)
export class StoreController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly cartService: CartService,
    private readonly checkoutService: CheckoutService,
  ) {}

  @Get('cart')
  async getCart(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Query(new ZodValidationPipe(getCartQuerySchema)) query: GetCartQuery,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.cartService.getActiveCart(tenantId, customerId, query.branchId);
  }

  @Post('cart/items')
  async addCartItem(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Body(new ZodValidationPipe(addCartItemRequestSchema)) body: AddCartItemRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.cartService.addItem(tenantId, customerId, body);
  }

  @Patch('cart/items/:itemId')
  async updateCartItem(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('itemId', new ZodValidationPipe(uuidSchema)) itemId: string,
    @Body(new ZodValidationPipe(updateCartItemRequestSchema)) body: UpdateCartItemRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.cartService.updateItem(tenantId, customerId, itemId, body);
  }

  @Delete('cart/items/:itemId')
  async removeCartItem(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('itemId', new ZodValidationPipe(uuidSchema)) itemId: string,
    @Query(new ZodValidationPipe(removeCartItemQuerySchema)) query: RemoveCartItemQuery,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.cartService.removeItem(tenantId, customerId, itemId, query.expectedVersion);
  }

  @Post('checkout/quote')
  async quote(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Body(new ZodValidationPipe(checkoutQuoteRequestSchema)) body: CheckoutQuoteRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.checkoutService.getQuote(tenantId, customerId, body);
  }

  @Post('checkout')
  async checkout(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Headers('idempotency-key') rawIdempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(checkoutRequestSchema)) body: CheckoutRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    const parsedKey = idempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!parsedKey.success) {
      throw DomainError.badRequest('Valid Idempotency-Key header is required.');
    }
    return this.checkoutService.checkout(tenantId, customerId, parsedKey.data, body);
  }

  @Get('orders')
  async listOrders(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Query(new ZodValidationPipe(storeOrdersQuerySchema)) query: StoreOrdersQuery,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.checkoutService.listCustomerOrders(tenantId, customerId, query.limit);
  }

  @Get('orders/:orderId')
  async getOrder(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('orderId', new ZodValidationPipe(uuidSchema)) orderId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.checkoutService.getCustomerOrder(tenantId, customerId, orderId);
  }

  private async resolveCustomerContext(request: Request, tenantSlug: string | undefined) {
    if (!request.authSession) {
      throw DomainError.unauthorized('Authentication required.');
    }
    const slug = tenantSlug?.trim().toLowerCase();
    if (!slug) {
      throw DomainError.tenantSelectionRequired();
    }

    const [tenant] = await this.dbConn.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (!tenant) {
      throw DomainError.notFound('Tenant not found.');
    }

    return { tenantId: tenant.id, customerId: request.authSession.user.id };
  }
}
