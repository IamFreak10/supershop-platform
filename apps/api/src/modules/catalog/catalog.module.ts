import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { LocalStorageAdapter } from './local-storage.adapter';
import { MerchantCatalogController } from './merchant-catalog.controller';
import { PublicCatalogController } from './public-catalog.controller';
import { STORAGE_ADAPTER } from './storage-adapter.interface';

@Module({
  controllers: [PublicCatalogController, MerchantCatalogController],
  providers: [
    LocalStorageAdapter,
    {
      provide: STORAGE_ADAPTER,
      useExisting: LocalStorageAdapter,
    },
    CatalogService,
  ],
  exports: [CatalogService],
})
export class CatalogModule {}
