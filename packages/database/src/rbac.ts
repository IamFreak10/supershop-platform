export const SYSTEM_ROLE_KEYS = ['owner', 'manager', 'seller', 'delivery_staff'] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export const PERMISSION_KEYS = [
  'tenant.read',
  'tenant.manage',
  'branch.read',
  'branch.manage',
  'staff.read',
  'staff.manage',
  'order.read',
  'order.accept',
  'order.reject',
  'order.pick',
  'order.pack',
  'order.dispatch',
  'order.complete',
  'inventory.read',
  'inventory.adjust',
  'product.read',
  'product.update',
] as const;
export type SystemPermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_DESCRIPTIONS: Record<SystemPermissionKey, string> = {
  'tenant.read': 'View tenant settings and metadata',
  'tenant.manage': 'Update tenant settings and branding',
  'branch.read': 'View branch details',
  'branch.manage': 'Create and update branches',
  'staff.read': 'View tenant staff directory',
  'staff.manage': 'Invite, update, and assign tenant staff',
  'order.read': 'View orders in authorized branches',
  'order.accept': 'Accept incoming orders',
  'order.reject': 'Reject incoming orders',
  'order.pick': 'Pick items for orders',
  'order.pack': 'Pack picked orders',
  'order.dispatch': 'Dispatch orders for delivery',
  'order.complete': 'Complete pickup or delivery handover',
  'inventory.read': 'View branch inventory balances',
  'inventory.adjust': 'Adjust branch inventory balances',
  'product.read': 'View catalog products',
  'product.update': 'Manage catalog products and pricing',
};

export const ROLE_DEFINITIONS: Record<
  SystemRoleKey,
  { name: string; permissions: readonly SystemPermissionKey[] }
> = {
  owner: {
    name: 'Owner',
    permissions: PERMISSION_KEYS,
  },
  manager: {
    name: 'Branch Manager',
    permissions: [
      'tenant.read',
      'branch.read',
      'staff.read',
      'order.read',
      'order.accept',
      'order.reject',
      'order.pick',
      'order.pack',
      'order.dispatch',
      'order.complete',
      'inventory.read',
      'inventory.adjust',
      'product.read',
      'product.update',
    ],
  },
  seller: {
    name: 'Seller',
    permissions: [
      'tenant.read',
      'branch.read',
      'order.read',
      'order.pick',
      'order.pack',
      'order.complete',
      'inventory.read',
      'product.read',
    ],
  },
  delivery_staff: {
    name: 'Delivery Staff',
    permissions: ['tenant.read', 'branch.read', 'order.read', 'order.dispatch', 'order.complete'],
  },
};
