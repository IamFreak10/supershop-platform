import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import {
  createBranchRequestSchema,
  updateBranchRequestSchema,
  type CreateBranchRequest,
  type UpdateBranchRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { BranchScopedParam, RequirePermission } from '../access-control/access-control.decorators';
import { BranchAccessGuard } from '../access-control/branch-access.guard';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { BranchesService } from './branches.service';

@Controller('merchant/branches')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard, BranchAccessGuard)
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @RequirePermission('branch.read')
  listBranches(@Req() request: Request) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.branchesService.listBranches(request.tenantContext);
  }

  @Get(':branchId')
  @RequirePermission('branch.read')
  @BranchScopedParam('branchId')
  getBranch(@Req() request: Request, @Param('branchId') branchId: string) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.branchesService.getBranch(request.tenantContext, branchId);
  }

  @Post()
  @RequirePermission('branch.manage')
  createBranch(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createBranchRequestSchema)) body: CreateBranchRequest,
  ) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.branchesService.createBranch(request.tenantContext, body, request.ip);
  }

  @Patch(':branchId')
  @RequirePermission('branch.manage')
  @BranchScopedParam('branchId')
  updateBranch(
    @Req() request: Request,
    @Param('branchId') branchId: string,
    @Body(new ZodValidationPipe(updateBranchRequestSchema)) body: UpdateBranchRequest,
  ) {
    if (!request.tenantContext) {
      throw DomainError.forbidden();
    }
    return this.branchesService.updateBranch(request.tenantContext, branchId, body, request.ip);
  }
}
