import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import {
  createCategoryRequestSchema,
  createProductRequestSchema,
  createVariantRequestSchema,
  signedUploadRequestSchema,
  updateCategoryRequestSchema,
  updateProductRequestSchema,
  upsertBranchProductRequestSchema,
  uuidSchema,
  type CreateCategoryRequest,
  type CreateProductRequest,
  type CreateVariantRequest,
  type SignedUploadRequest,
  type UpdateCategoryRequest,
  type UpdateProductRequest,
  type UpsertBranchProductRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { BranchScopedParam, RequirePermission } from '../access-control/access-control.decorators';
import { BranchAccessGuard } from '../access-control/branch-access.guard';
import { PermissionGuard } from '../access-control/permission.guard';
import { AuthGuard } from '../identity/auth.guard';
import { TenantContextGuard } from '../tenancy/tenant-context.guard';
import { CatalogService } from './catalog.service';

@Controller('merchant')
@UseGuards(AuthGuard, TenantContextGuard, PermissionGuard, BranchAccessGuard)
export class MerchantCatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  @RequirePermission('product.read')
  listCategories(@Req() request: Request) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.listCategories(request.tenantContext);
  }

  @Post('categories')
  @RequirePermission('product.update')
  createCategory(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createCategoryRequestSchema)) body: CreateCategoryRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.createCategory(request.tenantContext, body, request.ip);
  }

  @Patch('categories/:categoryId')
  @RequirePermission('product.update')
  updateCategory(
    @Req() request: Request,
    @Param('categoryId', new ZodValidationPipe(uuidSchema)) categoryId: string,
    @Body(new ZodValidationPipe(updateCategoryRequestSchema)) body: UpdateCategoryRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.updateCategory(request.tenantContext, categoryId, body, request.ip);
  }

  @Get('products')
  @RequirePermission('product.read')
  listProducts(@Req() request: Request) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.listProducts(request.tenantContext);
  }

  @Post('products/upload-url')
  @RequirePermission('product.update')
  createUploadUrl(
    @Req() request: Request,
    @Body(new ZodValidationPipe(signedUploadRequestSchema)) body: SignedUploadRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.createSignedUpload(request.tenantContext, body);
  }

  @Get('products/:productId')
  @RequirePermission('product.read')
  getProduct(
    @Req() request: Request,
    @Param('productId', new ZodValidationPipe(uuidSchema)) productId: string,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.getProduct(request.tenantContext, productId);
  }

  @Post('products')
  @RequirePermission('product.update')
  createProduct(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createProductRequestSchema)) body: CreateProductRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.createProduct(request.tenantContext, body, request.ip);
  }

  @Patch('products/:productId')
  @RequirePermission('product.update')
  updateProduct(
    @Req() request: Request,
    @Param('productId', new ZodValidationPipe(uuidSchema)) productId: string,
    @Body(new ZodValidationPipe(updateProductRequestSchema)) body: UpdateProductRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.updateProduct(request.tenantContext, productId, body, request.ip);
  }

  @Post('products/:productId/variants')
  @RequirePermission('product.update')
  createVariant(
    @Req() request: Request,
    @Param('productId', new ZodValidationPipe(uuidSchema)) productId: string,
    @Body(new ZodValidationPipe(createVariantRequestSchema)) body: CreateVariantRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.createVariant(request.tenantContext, productId, body, request.ip);
  }

  @Get('branches/:branchId/products')
  @RequirePermission('product.read')
  @BranchScopedParam('branchId')
  listBranchProducts(@Req() request: Request, @Param('branchId') branchId: string) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.listBranchProducts(request.tenantContext, branchId);
  }

  @Put('branches/:branchId/products')
  @RequirePermission('product.update')
  @BranchScopedParam('branchId')
  upsertBranchProduct(
    @Req() request: Request,
    @Param('branchId') branchId: string,
    @Body(new ZodValidationPipe(upsertBranchProductRequestSchema)) body: UpsertBranchProductRequest,
  ) {
    if (!request.tenantContext) throw DomainError.forbidden();
    return this.catalogService.upsertBranchProduct(
      request.tenantContext,
      branchId,
      body,
      request.ip,
    );
  }
}
