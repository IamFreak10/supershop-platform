'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { hasPermission } from '../lib/format';
import type { Branch, PosConnection, PosImportPreview, PosSyncJob } from '../lib/types';

export function PosView({
  ctx,
  permissions,
  activeBranch,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  activeBranch: Branch | null;
}) {
  const [connections, setConnections] = useState<PosConnection[]>([]);
  const [jobs, setJobs] = useState<PosSyncJob[]>([]);
  const [providerName, setProviderName] = useState('');
  const [csv, setCsv] = useState('');
  const [importType, setImportType] = useState<'products' | 'stock'>('products');
  const [preview, setPreview] = useState<PosImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canRead = hasPermission(permissions, 'inventory.read');
  const canAdjust = hasPermission(permissions, 'inventory.adjust');

  const load = async () => {
    setError(null);
    try {
      const [connectionRes, jobRes] = await Promise.all([
        adminApi.listPosConnections(ctx),
        adminApi.listPosSyncJobs(ctx),
      ]);
      setConnections(connectionRes.items);
      setJobs(jobRes.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load POS data.');
    }
  };

  useEffect(() => {
    void load();
  }, [ctx.tenantSlug, ctx.token]);

  const createConnection = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeBranch) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.createPosConnection(ctx, {
        providerName: providerName.trim(),
        connectionType: 'csv',
        branchId: activeBranch.id,
      });
      setProviderName('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create POS connection.');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async (dryRun: boolean) => {
    if (!activeBranch || !csv.trim()) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const payload = {
        branchId: activeBranch.id,
        csv: csv.trim(),
        dryRun,
        idempotencyKey: `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
      const result =
        importType === 'products'
          ? await adminApi.previewOrImportPosProducts(ctx, payload)
          : await adminApi.previewOrImportPosStock(ctx, payload);
      setPreview(result);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process POS CSV.');
    } finally {
      setBusy(false);
    }
  };

  const retryJob = async (jobId: string) => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.retryPosSyncJob(ctx, jobId);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to retry POS sync.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">POS &amp; CSV</h1>
          <p className="page-subtitle">
            Validate and import product or stock data for the active branch.
          </p>
        </div>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="form-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Connections</h2>
            <span className="panel-meta">{connections.length} configured</span>
          </div>
          <form className="panel-body" onSubmit={(event) => void createConnection(event)}>
            <div className="field">
              <label htmlFor="pos-provider">Provider name</label>
              <input
                id="pos-provider"
                required
                disabled={!canAdjust || busy}
                value={providerName}
                onChange={(event) => setProviderName(event.target.value)}
                placeholder="Branch POS"
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canAdjust || busy || !activeBranch}
            >
              {busy ? 'Saving…' : 'Create CSV connection'}
            </button>
          </form>
          {connections.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Type</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {connections.map((connection) => (
                    <tr key={connection.id}>
                      <td>{connection.providerName}</td>
                      <td>{connection.connectionType.toUpperCase()}</td>
                      <td>{connection.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">CSV import</h2>
            <span className="panel-meta">{activeBranch?.code ?? 'No branch'}</span>
          </div>
          <div className="panel-body">
            <div className="field">
              <label htmlFor="pos-import-type">Import type</label>
              <select
                id="pos-import-type"
                disabled={!canAdjust || busy}
                value={importType}
                onChange={(event) => setImportType(event.target.value as 'products' | 'stock')}
              >
                <option value="products">Products</option>
                <option value="stock">Stock</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="pos-csv">CSV data</label>
              <textarea
                id="pos-csv"
                rows={10}
                disabled={!canAdjust || busy}
                value={csv}
                onChange={(event) => setCsv(event.target.value)}
                placeholder={
                  importType === 'products'
                    ? 'external_id,sku,name,price\nitem-1,SKU-1,Milk,120'
                    : 'sku,quantity\nSKU-1,25'
                }
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn"
                disabled={!canAdjust || busy || !activeBranch || !csv.trim()}
                onClick={() => void runImport(true)}
              >
                Preview
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canAdjust || busy || !activeBranch || !csv.trim()}
                onClick={() => void runImport(false)}
              >
                Import
              </button>
            </div>
          </div>
        </section>
      </div>

      {preview && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">{preview.dryRun ? 'Preview result' : 'Import result'}</h2>
            <span className="panel-meta tabular">
              {preview.recordsSuccess} valid · {preview.recordsFailed} failed
            </span>
          </div>
          {preview.errors.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Field</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.errors.map((item, index) => (
                    <tr key={`${item.rowNumber}-${index}`}>
                      <td className="tabular">{item.rowNumber}</td>
                      <td>{item.field ?? '—'}</td>
                      <td>{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Sync jobs</h2>
          <span className="panel-meta">{jobs.length} recent</span>
        </div>
        {jobs.length === 0 ? (
          <div className="panel-body">No POS sync jobs yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Records</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>{job.jobType.replace('_', ' ')}</td>
                    <td>{job.status}</td>
                    <td className="tabular">
                      {job.recordsSuccess}/{job.recordsTotal}
                    </td>
                    <td>{new Date(job.createdAt).toLocaleString()}</td>
                    <td>
                      {job.status === 'failed' && canAdjust && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => void retryJob(job.id)}
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
