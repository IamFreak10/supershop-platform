import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { PricingService } from './pricing.service';
import { RetentionService } from './retention.service';
import { StoreController } from './store.controller';

@Module({
  imports: [IdentityModule, InventoryModule, NotificationsModule],
  controllers: [StoreController],
  providers: [PricingService, CartService, CheckoutService, RetentionService],
  exports: [CartService, PricingService, CheckoutService, RetentionService],
})
export class StoreModule {}
