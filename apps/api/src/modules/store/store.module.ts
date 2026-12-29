import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { PricingService } from './pricing.service';
import { StoreController } from './store.controller';

@Module({
  imports: [IdentityModule, InventoryModule, NotificationsModule],
  controllers: [StoreController],
  providers: [PricingService, CartService, CheckoutService],
  exports: [CartService, PricingService, CheckoutService],
})
export class StoreModule {}
