import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { MerchantInventoryController } from './merchant-inventory.controller';

@Module({
  controllers: [MerchantInventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
