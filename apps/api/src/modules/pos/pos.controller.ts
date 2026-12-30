import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  createPosConnectionRequestSchema,
  posImportRequestSchema,
  uuidSchema,
  type CreatePosConnectionRequest,
  type PosImportRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequirePermission } from '../access-control/access-control.decorators';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { PosService } from './pos.service';

@Controller('merchant/pos')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard)
export class PosController {
  constructor(private readonly posService: PosService) {}

  @Get('connections')
  @RequirePermission('inventory.read')
  listConnections(@Req() request: Request) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.listConnections(request.tenantContext);
  }

  @Post('connections')
  @RequirePermission('inventory.adjust')
  createConnection(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createPosConnectionRequestSchema))
    body: CreatePosConnectionRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.createConnection(request.tenantContext, body, request.ip);
  }

  @Post('connections/:id/test')
  @RequirePermission('inventory.read')
  testConnection(
    @Req() request: Request,
    @Param('id', new ZodValidationPipe(uuidSchema)) id: string,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.testConnection(request.tenantContext, id);
  }

  @Post('import/products')
  @RequirePermission('product.update')
  importProducts(
    @Req() request: Request,
    @Body(new ZodValidationPipe(posImportRequestSchema)) body: PosImportRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.importProducts(request.tenantContext, body, request.ip);
  }

  @Post('import/stock')
  @RequirePermission('inventory.adjust')
  importStock(
    @Req() request: Request,
    @Body(new ZodValidationPipe(posImportRequestSchema)) body: PosImportRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.importStock(request.tenantContext, body, request.ip);
  }

  @Get('sync-jobs')
  @RequirePermission('inventory.read')
  listSyncJobs(@Req() request: Request) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.listSyncJobs(request.tenantContext);
  }

  @Post('sync-jobs/:id/retry')
  @RequirePermission('inventory.adjust')
  retrySyncJob(
    @Req() request: Request,
    @Param('id', new ZodValidationPipe(uuidSchema)) id: string,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.posService.retrySyncJob(request.tenantContext, id, request.ip);
  }
}
