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
  addSavedListItemRequestSchema,
  addCartItemRequestSchema,
  createSavedListRequestSchema,
  checkoutQuoteRequestSchema,
  checkoutRequestSchema,
  getCartQuerySchema,
  idempotencyKeySchema,
  removeCartItemQuerySchema,
  storeOrdersQuerySchema,
  updateCartItemRequestSchema,
  uuidSchema,
  type AddCartItemRequest,
  type AddSavedListItemRequest,
  type CheckoutQuoteRequest,
  type CheckoutRequest,
  type GetCartQuery,
  type CreateSavedListRequest,
  type RemoveCartItemQuery,
  type StoreOrdersQuery,
  type UpdateCartItemRequest,
} from '@supershop/contracts';
import { type DatabaseConnection } from '@supershop/database';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { DATABASE_CONNECTION } from '../database/database.module';
import { AuthGuard } from '../identity/auth.guard';
import { resolveActiveTenantBySlug } from '../tenancy/public-tenant.util';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { RetentionService } from './retention.service';
import { SslcommerzService } from './sslcommerz.service';

@Controller('store')
@UseGuards(AuthGuard)
export class StoreController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly cartService: CartService,
    private readonly checkoutService: CheckoutService,
    private readonly retentionService: RetentionService,
    private readonly sslcommerzService: SslcommerzService,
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

  @Get('payment-methods')
  async listPaymentMethods(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
  ) {
    await this.resolveCustomerContext(request, tenantSlug);
    return {
      methods: ['cod', 'pay_at_pickup'],
      sslcommerzSandboxEnabled: this.sslcommerzService.isSandboxEnabled(),
    };
  }

  @Post('orders/:orderId/sslcommerz-session')
  async createSslcommerzSession(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('orderId', new ZodValidationPipe(uuidSchema)) orderId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.sslcommerzService.createPaymentSession(tenantId, customerId, orderId);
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

  @Get('saved-lists')
  async listSavedLists(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.listSavedLists(tenantId, customerId);
  }

  @Post('saved-lists')
  async createSavedList(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Body(new ZodValidationPipe(createSavedListRequestSchema)) body: CreateSavedListRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.createSavedList(tenantId, customerId, body);
  }

  @Delete('saved-lists/:listId')
  async deleteSavedList(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('listId', new ZodValidationPipe(uuidSchema)) listId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.deleteSavedList(tenantId, customerId, listId);
  }

  @Post('saved-lists/:listId/items')
  async addSavedListItem(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('listId', new ZodValidationPipe(uuidSchema)) listId: string,
    @Body(new ZodValidationPipe(addSavedListItemRequestSchema)) body: AddSavedListItemRequest,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.addSavedListItem(tenantId, customerId, listId, body);
  }

  @Delete('saved-lists/:listId/items/:itemId')
  async deleteSavedListItem(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('listId', new ZodValidationPipe(uuidSchema)) listId: string,
    @Param('itemId', new ZodValidationPipe(uuidSchema)) itemId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.deleteSavedListItem(tenantId, customerId, listId, itemId);
  }

  @Post('saved-lists/:listId/add-to-cart')
  async addSavedListToCart(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('listId', new ZodValidationPipe(uuidSchema)) listId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.addSavedListToCart(tenantId, customerId, listId);
  }

  @Post('orders/:orderId/reorder')
  async reorderOrder(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('orderId', new ZodValidationPipe(uuidSchema)) orderId: string,
  ) {
    const { tenantId, customerId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.retentionService.reorderOrder(tenantId, customerId, orderId);
  }

  private async resolveCustomerContext(request: Request, tenantSlug: string | undefined) {
    if (!request.authSession) {
      throw DomainError.unauthorized('Authentication required.');
    }
    const tenant = await resolveActiveTenantBySlug(this.dbConn.db, tenantSlug);
    return { tenantId: tenant.id, customerId: request.authSession.user.id };
  }
}
