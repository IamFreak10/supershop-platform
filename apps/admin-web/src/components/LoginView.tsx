'use client';

import { useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, getApiBaseUrl } from '../lib/api';

export function LoginView({
  onAuthenticated,
}: {
  onAuthenticated: (token: string) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await adminApi.register({
              email: email.trim(),
              password,
              displayName: displayName.trim() || email.trim().split('@')[0]!,
            })
          : await adminApi.login(email.trim(), password);
      await onAuthenticated(res.accessToken);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-shell">
      <form className="login-card" onSubmit={(e) => void handleSubmit(e)}>
        <div className="login-brand">
          <div className="brand-mark" aria-hidden="true">
            S
          </div>
          <div>
            <h1 className="login-title">SuperShop Admin</h1>
            <p className="login-sub">Merchant catalog, stock &amp; fulfillment console</p>
          </div>
        </div>

        {error && (
          <div className="banner banner-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="owner@greenbasket.local"
          />
        </div>

        {mode === 'register' && (
          <div className="field">
            <label htmlFor="login-name">Display name</label>
            <input
              id="login-name"
              autoComplete="name"
              required
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Store owner"
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}
        </button>

        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => setMode((current) => (current === 'signin' ? 'register' : 'signin'))}
        >
          {mode === 'signin' ? 'Create a merchant account' : 'Back to sign in'}
        </button>

        <div className="login-hint">
          Connected API: <code className="tabular">{getApiBaseUrl()}</code>
          <br />
          For local development after <code>pnpm db:seed</code>, use{' '}
          <code>owner@greenbasket.local</code> (or manager/seller accounts) with your configured{' '}
          <code>SEED_DEMO_PASSWORD</code>.
        </div>
      </form>
    </main>
  );
}
