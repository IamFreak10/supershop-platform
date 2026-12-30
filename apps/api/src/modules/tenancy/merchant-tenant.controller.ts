import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { updateTenantRequestSchema, type UpdateTenantRequest } from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequirePermission } from '../access-control/access-control.decorators';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from './tenant-context.guard';
import { TenancyService } from './tenancy.service';

@Controller('merchant/tenant')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard)
export class MerchantTenantController {
  constructor(private readonly tenancyService: TenancyService) {}

  @Get()
  @RequirePermission('tenant.read')
  getTenant(@Req() request: Request) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.tenancyService.getMerchantTenant(request.tenantContext);
  }

  @Get('subscription')
  @RequirePermission('tenant.read')
  getSubscription(@Req() request: Request) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.tenancyService.getMerchantSubscription(request.tenantContext);
  }

  @Patch()
  @RequirePermission('tenant.manage')
  updateTenant(
    @Req() request: Request,
    @Body(new ZodValidationPipe(updateTenantRequestSchema)) body: UpdateTenantRequest,
  ) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.tenancyService.updateMerchantTenant(request.tenantContext, body, request.ip);
  }
}
