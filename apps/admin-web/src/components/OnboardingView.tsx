'use client';

import { useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';

export function OnboardingView({
  ctx,
  onComplete,
  onLogout,
}: {
  ctx: RequestContext;
  onComplete: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [tenantName, setTenantName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await adminApi.onboardTenant(ctx, {
        tenantName: tenantName.trim(),
        tenantSlug: tenantSlug.trim(),
        timezone: timezone.trim(),
        branchName: branchName.trim(),
        branchCode: branchCode.trim(),
        branchAddress: branchAddress.trim(),
      });
      await onComplete();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create store.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-shell">
      <form
        className="login-card"
        style={{ maxWidth: 620 }}
        onSubmit={(event) => void handleSubmit(event)}
      >
        <h1 className="login-title">Create your store</h1>
        <p className="login-sub">Set up the tenant and its first branch.</p>
        {error && (
          <div className="banner banner-error" role="alert">
            <span>{error}</span>
          </div>
        )}
        <div className="form-grid">
          <div className="field">
            <label htmlFor="tenant-name">Store name</label>
            <input
              id="tenant-name"
              required
              value={tenantName}
              onChange={(event) => setTenantName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="tenant-slug">Store slug</label>
            <input
              id="tenant-slug"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              value={tenantSlug}
              onChange={(event) => setTenantSlug(event.target.value.toLowerCase())}
              placeholder="my-grocery"
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="tenant-timezone">Timezone</label>
          <input
            id="tenant-timezone"
            required
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
          />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="branch-name">Branch name</label>
            <input
              id="branch-name"
              required
              value={branchName}
              onChange={(event) => setBranchName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="branch-code">Branch code</label>
            <input
              id="branch-code"
              required
              pattern="[A-Za-z0-9_-]+"
              value={branchCode}
              onChange={(event) => setBranchCode(event.target.value.toUpperCase())}
              placeholder="HQ-01"
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="branch-address">Branch address</label>
          <input
            id="branch-address"
            required
            value={branchAddress}
            onChange={(event) => setBranchAddress(event.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create store'}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      </form>
    </main>
  );
}
