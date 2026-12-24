import { Global, Module } from '@nestjs/common';
import { MerchantTenantController } from './merchant-tenant.controller';
import { PublicStoresController } from './public-stores.controller';
import { TenantContextGuard } from './tenant-context.guard';
import { TenancyService } from './tenancy.service';

@Global()
@Module({
  controllers: [PublicStoresController, MerchantTenantController],
  providers: [TenancyService, TenantContextGuard],
  exports: [TenancyService, TenantContextGuard],
})
export class TenancyModule {}
