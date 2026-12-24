import type { AuthSessionContext } from '../modules/identity/auth-provider.interface';
import type { TenantContext } from '../modules/tenancy/tenancy.types';

declare global {
  namespace Express {
    export interface Request {
      requestId: string;
      authSession?: AuthSessionContext;
      tenantContext?: TenantContext;
    }
  }
}

export {};
