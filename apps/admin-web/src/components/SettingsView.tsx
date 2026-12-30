'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { hasPermission } from '../lib/format';
import type { MerchantTenant, TenantSubscription } from '../lib/types';

export function SettingsView({
  ctx,
  permissions,
  tenant,
  onReload,
  onNotify,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  tenant: MerchantTenant | null;
  onReload: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}) {
  const canManage = hasPermission(permissions, 'tenant.manage');

  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0F6A56');
  const [secondaryColor, setSecondaryColor] = useState('#8A5300');
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [busy, setBusy] = useState(false);
  const [subscription, setSubscription] = useState<TenantSubscription | null>(null);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenant) return;
    setName(tenant.name);
    setLogoUrl(tenant.logoUrl ?? '');
    setPrimaryColor(tenant.primaryColor);
    setSecondaryColor(tenant.secondaryColor);
    setTimezone(tenant.timezone);
  }, [tenant]);

  useEffect(() => {
    void adminApi
      .getSubscription(ctx)
      .then(setSubscription)
      .catch((err: unknown) =>
        setSubscriptionError(
          err instanceof ApiClientError ? err.message : 'Unable to load subscription.',
        ),
      );
  }, [ctx.tenantSlug, ctx.token]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.updateTenant(ctx, {
        name: name.trim(),
        logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim(),
        primaryColor: primaryColor.trim(),
        secondaryColor: secondaryColor.trim(),
        timezone: timezone.trim(),
      });
      await onReload();
      onNotify('success', 'Store branding settings updated.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Store settings</h1>
          <p className="page-subtitle">Tenant identity, brand colors, and storefront timezone.</p>
        </div>
      </div>

      <section className="panel" style={{ maxWidth: 680 }}>
        <div className="panel-header">
          <h2 className="panel-title">Profile &amp; branding</h2>
          {tenant && <span className="panel-meta">Slug: {tenant.slug}</span>}
        </div>
        <form className="panel-body" onSubmit={(e) => void handleSave(e)}>
          <div className="field">
            <label htmlFor="set-name">Store name</label>
            <input
              id="set-name"
              required
              disabled={!canManage || busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="set-logo">Logo URL (optional)</label>
            <input
              id="set-logo"
              type="url"
              disabled={!canManage || busy}
              placeholder="https://cdn.example.com/logo.svg"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
            />
            <span className="field-hint">Must be a full http:// or https:// URL.</span>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="set-primary">Primary color</label>
              <div className="color-row">
                <span className="color-preview" style={{ background: primaryColor }} />
                <input
                  id="set-primary"
                  pattern="^#[0-9a-fA-F]{6}$"
                  required
                  disabled={!canManage || busy}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="set-secondary">Secondary color</label>
              <div className="color-row">
                <span className="color-preview" style={{ background: secondaryColor }} />
                <input
                  id="set-secondary"
                  pattern="^#[0-9a-fA-F]{6}$"
                  required
                  disabled={!canManage || busy}
                  value={secondaryColor}
                  onChange={(e) => setSecondaryColor(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="field">
            <label htmlFor="set-tz">Timezone</label>
            <input
              id="set-tz"
              required
              disabled={!canManage || busy}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            />
          </div>
          {canManage ? (
            <div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save settings
              </button>
            </div>
          ) : (
            <p className="field-hint">Read-only access (missing tenant.manage).</p>
          )}
        </form>
      </section>

      <section className="panel" style={{ maxWidth: 680 }}>
        <div className="panel-header">
          <h2 className="panel-title">Subscription</h2>
          {subscription && <span className="panel-meta tabular">{subscription.status}</span>}
        </div>
        <div className="panel-body">
          {subscriptionError ? (
            <p className="field-hint" role="alert">
              {subscriptionError}
            </p>
          ) : subscription ? (
            <div className="form-grid">
              <div>
                <span className="field-hint">Plan</span>
                <strong>{subscription.plan.name}</strong>
              </div>
              <div>
                <span className="field-hint">Monthly price</span>
                <strong className="tabular">
                  {subscription.plan.currency} {subscription.plan.monthlyPrice}
                </strong>
              </div>
              {subscription.trialEndsAt && (
                <div>
                  <span className="field-hint">Trial ends</span>
                  <strong>{new Date(subscription.trialEndsAt).toLocaleString()}</strong>
                </div>
              )}
              {subscription.currentPeriodEndsAt && (
                <div>
                  <span className="field-hint">Period ends</span>
                  <strong>{new Date(subscription.currentPeriodEndsAt).toLocaleString()}</strong>
                </div>
              )}
            </div>
          ) : (
            <p className="field-hint">Loading subscription…</p>
          )}
        </div>
      </section>
    </>
  );
}
