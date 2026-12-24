import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@supershop/contracts';

export const REQUIRED_PERMISSION_KEY = 'supershop:required_permission';
export const BRANCH_PARAM_KEY = 'supershop:branch_param';

export const RequirePermission = (permission: PermissionKey) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);

export const BranchScopedParam = (paramName = 'branchId') =>
  SetMetadata(BRANCH_PARAM_KEY, paramName);
