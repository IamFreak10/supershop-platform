import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AccessControlModule } from './modules/access-control/access-control.module';
import { AuditModule } from './modules/audit/audit.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ConfigModule } from './modules/config/config.module';
import { DatabaseModule } from './modules/database/database.module';
import { IdentityModule } from './modules/identity/identity.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PosModule } from './modules/pos/pos.module';
import { StaffModule } from './modules/staff/staff.module';
import { StoreModule } from './modules/store/store.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuditModule,
    AccessControlModule,
    IdentityModule,
    TenancyModule,
    BranchesModule,
    CatalogModule,
    InventoryModule,
    NotificationsModule,
    FulfillmentModule,
    StoreModule,
    StaffModule,
    PosModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
