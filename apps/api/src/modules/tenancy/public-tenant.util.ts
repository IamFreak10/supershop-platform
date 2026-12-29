import { and, eq, inArray, tenants, type Database } from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';

export async function resolveActiveTenantBySlug(
  db: Database,
  rawTenantSlug: string | undefined,
): Promise<{ id: string; slug: string }> {
  const slug = rawTenantSlug?.trim().toLowerCase();
  if (!slug) {
    throw DomainError.tenantSelectionRequired();
  }

  const [tenant] = await db
    .select({ id: tenants.id, slug: tenants.slug })
    .from(tenants)
    .where(and(eq(tenants.slug, slug), inArray(tenants.status, ['active', 'trial'])))
    .limit(1);

  if (!tenant) {
    throw DomainError.notFound('Tenant not found.');
  }

  return tenant;
}
