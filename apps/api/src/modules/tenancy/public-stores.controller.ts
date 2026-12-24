import { Controller, Get, Param } from '@nestjs/common';
import { TenancyService } from './tenancy.service';

@Controller('stores')
export class PublicStoresController {
  constructor(private readonly tenancyService: TenancyService) {}

  @Get()
  listStores() {
    return this.tenancyService.listPublicStores();
  }

  @Get(':slug')
  getStore(@Param('slug') slug: string) {
    return this.tenancyService.getPublicStoreBySlug(slug.trim().toLowerCase());
  }

  @Get(':slug/branches')
  getStoreBranches(@Param('slug') slug: string) {
    return this.tenancyService.listPublicBranchesBySlug(slug.trim().toLowerCase());
  }
}
