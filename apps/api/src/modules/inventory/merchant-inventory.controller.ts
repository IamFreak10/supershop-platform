import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  adjustInventoryRequestSchema,
  createReservationRequestSchema,
  inventoryQuerySchema,
  inventoryTransactionsQuerySchema,
  transitionReservationRequestSchema,
  updateInventoryThresholdRequestSchema,
  uuidSchema,
  type AdjustInventoryRequest,
  type CreateReservationRequest,
  type InventoryQuery,
  type InventoryTransactionsQuery,
  type TransitionReservationRequest,
  type UpdateInventoryThresholdRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { BranchScopedParam, RequirePermission } from '../access-control/access-control.decorators';
import { BranchAccessGuard } from '../access-control/branch-access.guard';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { InventoryService } from './inventory.service';

@Controller('merchant')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard, BranchAccessGuard)
export class MerchantInventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('branches/:branchId/inventory')
  @RequirePermission('inventory.read')
  @BranchScopedParam('branchId')
  listBalances(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Query(new ZodValidationPipe(inventoryQuerySchema)) query: InventoryQuery,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.listBalances(request.tenantContext, branchId, query);
  }

  @Get('branches/:branchId/inventory/transactions')
  @RequirePermission('inventory.read')
  @BranchScopedParam('branchId')
  listTransactions(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Query(new ZodValidationPipe(inventoryTransactionsQuerySchema))
    query: InventoryTransactionsQuery,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.listTransactions(request.tenantContext, branchId, query);
  }

  @Patch('branches/:branchId/inventory/:branchProductId')
  @RequirePermission('inventory.adjust')
  @BranchScopedParam('branchId')
  updateThreshold(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Param('branchProductId', new ZodValidationPipe(uuidSchema)) branchProductId: string,
    @Body(new ZodValidationPipe(updateInventoryThresholdRequestSchema))
    body: UpdateInventoryThresholdRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.updateThreshold(
      request.tenantContext,
      branchId,
      branchProductId,
      body,
      request.ip,
    );
  }

  @Post('branches/:branchId/inventory/adjustments')
  @RequirePermission('inventory.adjust')
  @BranchScopedParam('branchId')
  adjustStock(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Body(new ZodValidationPipe(adjustInventoryRequestSchema)) body: AdjustInventoryRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.adjustStock(request.tenantContext, branchId, body, request.ip);
  }

  @Post('branches/:branchId/inventory/reservations')
  @RequirePermission('inventory.adjust')
  @BranchScopedParam('branchId')
  reserveStock(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Body(new ZodValidationPipe(createReservationRequestSchema)) body: CreateReservationRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.reserveStock(request.tenantContext, branchId, body, request.ip);
  }

  @Post('branches/:branchId/inventory/reservations/:reservationId/release')
  @RequirePermission('inventory.adjust')
  @BranchScopedParam('branchId')
  releaseReservation(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Param('reservationId', new ZodValidationPipe(uuidSchema)) reservationId: string,
    @Body(new ZodValidationPipe(transitionReservationRequestSchema))
    body: TransitionReservationRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.releaseReservation(
      request.tenantContext,
      branchId,
      reservationId,
      body,
      request.ip,
    );
  }

  @Post('branches/:branchId/inventory/reservations/:reservationId/consume')
  @RequirePermission('inventory.adjust')
  @BranchScopedParam('branchId')
  consumeReservation(
    @Req() request: Request,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Param('reservationId', new ZodValidationPipe(uuidSchema)) reservationId: string,
    @Body(new ZodValidationPipe(transitionReservationRequestSchema))
    body: TransitionReservationRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.inventoryService.consumeReservation(
      request.tenantContext,
      branchId,
      reservationId,
      body,
      request.ip,
    );
  }
}
