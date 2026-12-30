import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { PricingService } from './pricing.service';
import { RetentionService } from './retention.service';
import { SslcommerzCallbackController } from './sslcommerz-callback.controller';
import { SslcommerzService } from './sslcommerz.service';
import { StoreController } from './store.controller';

@Module({
  imports: [IdentityModule, InventoryModule, NotificationsModule],
  controllers: [StoreController, SslcommerzCallbackController],
  providers: [PricingService, CartService, CheckoutService, RetentionService, SslcommerzService],
  exports: [CartService, PricingService, CheckoutService, RetentionService, SslcommerzService],
})
export class StoreModule {}
