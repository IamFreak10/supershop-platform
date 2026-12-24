import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import {
  createStaffRequestSchema,
  updateStaffRequestSchema,
  uuidSchema,
  type CreateStaffRequest,
  type UpdateStaffRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RequirePermission } from '../access-control/access-control.decorators';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { StaffService } from './staff.service';

@Controller('merchant/staff')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard)
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  @RequirePermission('staff.read')
  listStaff(@Req() request: Request) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.staffService.listStaff(request.tenantContext);
  }

  @Post()
  @RequirePermission('staff.manage')
  createStaff(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createStaffRequestSchema)) body: CreateStaffRequest,
  ) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.staffService.createStaff(request.tenantContext, body, request.ip);
  }

  @Patch(':memberId')
  @RequirePermission('staff.manage')
  updateStaff(
    @Req() request: Request,
    @Param('memberId', new ZodValidationPipe(uuidSchema)) memberId: string,
    @Body(new ZodValidationPipe(updateStaffRequestSchema)) body: UpdateStaffRequest,
  ) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.staffService.updateStaff(request.tenantContext, memberId, body, request.ip);
  }
}
