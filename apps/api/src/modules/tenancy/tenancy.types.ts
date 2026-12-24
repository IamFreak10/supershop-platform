export interface TenantContext {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantStatus: string;
  tenantMemberId: string;
  userId: string;
  roles: ReadonlySet<string>;
  permissions: ReadonlySet<string>;
  assignedBranchIds: ReadonlySet<string>;
  hasTenantWideBranchAccess: boolean;
}
