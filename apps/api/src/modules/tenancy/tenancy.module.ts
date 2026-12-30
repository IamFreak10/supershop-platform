import { Global, Module } from '@nestjs/common';
import { MerchantTenantController } from './merchant-tenant.controller';
import { OnboardingController } from './onboarding.controller';
import { PublicStoresController } from './public-stores.controller';
import { TenantContextGuard } from './tenant-context.guard';
import { TenancyService } from './tenancy.service';

@Global()
@Module({
  controllers: [PublicStoresController, MerchantTenantController, OnboardingController],
  providers: [TenancyService, TenantContextGuard],
  exports: [TenancyService, TenantContextGuard],
})
export class TenancyModule {}
