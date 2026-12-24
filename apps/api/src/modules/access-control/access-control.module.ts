import { Global, Module } from '@nestjs/common';
import { BranchAccessGuard } from './branch-access.guard';
import { PermissionGuard } from './permission.guard';

@Global()
@Module({
  providers: [PermissionGuard, BranchAccessGuard],
  exports: [PermissionGuard, BranchAccessGuard],
})
export class AccessControlModule {}
