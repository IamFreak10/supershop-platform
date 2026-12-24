import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  merchantOrdersQuerySchema,
  orderTransitionRequestSchema,
  uuidSchema,
  type MerchantOrdersQuery,
  type OrderTransitionRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { BranchScopedParam, RequirePermission } from '../access-control/access-control.decorators';
import { BranchAccessGuard } from '../access-control/branch-access.guard';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { FulfillmentService } from './fulfillment.service';

@Controller('merchant/branches/:branchId/orders')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard, BranchAccessGuard)
@BranchScopedParam('branchId')
export class FulfillmentController {
  constructor(private readonly fulfillmentService: FulfillmentService) {}

  @Get()
  @RequirePermission('order.read')
  list(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Query(new ZodValidationPipe(merchantOrdersQuerySchema)) query: MerchantOrdersQuery,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.fulfillmentService.listOrders(request.tenantContext, branchId, query);
  }

  @Get(':orderId')
  @RequirePermission('order.read')
  get(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Param('orderId', new ZodValidationPipe(uuidSchema)) orderId: string,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.fulfillmentService.getOrder(request.tenantContext, branchId, orderId);
  }

  @Post(':orderId/transition')
  transition(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Param('orderId', new ZodValidationPipe(uuidSchema)) orderId: string,
    @Body(new ZodValidationPipe(orderTransitionRequestSchema)) body: OrderTransitionRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    const permission = {
      confirmed: 'order.accept',
      cancelled: 'order.reject',
      processing: 'order.pick',
      ready_for_pickup: 'order.pack',
      dispatched: 'order.dispatch',
      completed: 'order.complete',
    }[body.status] as Parameters<typeof RequirePermission>[0];
    if (!request.tenantContext.permissions.has(permission)) throw DomainError.forbidden();
    return this.fulfillmentService.transition(
      request.tenantContext,
      branchId,
      orderId,
      body,
      request.ip,
    );
  }
}
