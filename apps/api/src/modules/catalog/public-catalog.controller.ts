import { Controller, Get, Param, Query } from '@nestjs/common';
import { catalogQuerySchema, uuidSchema, type CatalogQuery } from '@supershop/contracts';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CatalogService } from './catalog.service';

@Controller('stores/:slug')
export class PublicCatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('categories')
  listCategories(@Param('slug') slug: string) {
    return this.catalogService.listPublicCategories(slug.trim().toLowerCase());
  }

  @Get('branches/:branchId/catalog')
  getBranchCatalog(
    @Param('slug') slug: string,
    @Param('branchId', new ZodValidationPipe(uuidSchema)) branchId: string,
    @Query(new ZodValidationPipe(catalogQuerySchema)) query: CatalogQuery,
  ) {
    return this.catalogService.listPublicBranchCatalog(slug.trim().toLowerCase(), branchId, query);
  }

  @Get('products/:productId')
  getProduct(
    @Param('slug') slug: string,
    @Param('productId', new ZodValidationPipe(uuidSchema)) productId: string,
  ) {
    return this.catalogService.getPublicProductById(slug.trim().toLowerCase(), productId);
  }
}
