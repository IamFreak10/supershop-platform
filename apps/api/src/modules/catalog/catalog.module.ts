import { Module } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import { APP_ENV } from '../config/config.module';
import { CatalogService } from './catalog.service';
import { LocalStorageAdapter } from './local-storage.adapter';
import { MediaController } from './media.controller';
import { MerchantCatalogController } from './merchant-catalog.controller';
import { PublicCatalogController } from './public-catalog.controller';
import { S3StorageAdapter } from './s3-storage.adapter';
import { STORAGE_ADAPTER, type StorageAdapter } from './storage-adapter.interface';

@Module({
  controllers: [PublicCatalogController, MerchantCatalogController, MediaController],
  providers: [
    LocalStorageAdapter,
    {
      provide: STORAGE_ADAPTER,
      inject: [APP_ENV, LocalStorageAdapter],
      useFactory: (env: AppEnvironment, localStorage: LocalStorageAdapter): StorageAdapter =>
        env.STORAGE_DRIVER === 's3' ? S3StorageAdapter.fromEnvironment(env) : localStorage,
    },
    CatalogService,
  ],
  exports: [CatalogService, STORAGE_ADAPTER],
})
export class CatalogModule {}
