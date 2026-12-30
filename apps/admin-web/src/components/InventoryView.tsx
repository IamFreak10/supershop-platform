'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { formatRelativeTime, generateIdempotencyKey, hasPermission } from '../lib/format';
import type {
  Branch,
  InventoryBalanceRow,
  InventoryTransactionRow,
  ManualTransactionType,
} from '../lib/types';

const ADJUSTMENT_TYPES: Array<{ value: ManualTransactionType; label: string }> = [
  { value: 'receive', label: 'Receive stock (+)' },
  { value: 'adjustment', label: 'Manual adjustment (±)' },
  { value: 'return', label: 'Customer return (+)' },
  { value: 'waste', label: 'Waste / shrinkage (-)' },
  { value: 'count', label: 'Cycle count delta (±)' },
  { value: 'opening', label: 'Opening balance (+)' },
];

export function InventoryView({
  ctx,
  permissions,
  activeBranch,
  balances,
  onReload,
  onNotify,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  activeBranch: Branch | null;
  balances: InventoryBalanceRow[];
  onReload: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}) {
  const canAdjust = hasPermission(permissions, 'inventory.adjust');

  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [selectedBpId, setSelectedBpId] = useState<string>('');
  const [txType, setTxType] = useState<ManualTransactionType>('receive');
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [thresholdInput, setThresholdInput] = useState('');
  const [transactions, setTransactions] = useState<InventoryTransactionRow[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const visibleBalances = lowStockOnly ? balances.filter((b) => b.isLowStock) : balances;
  const selectedBalance = balances.find((b) => b.branchProductId === selectedBpId) ?? null;

  const loadTransactions = useCallback(async () => {
    if (!activeBranch) {
      setTransactions([]);
      return;
    }
    setTxLoading(true);
    try {
      const res = await adminApi.listInventoryTransactions(
        ctx,
        activeBranch.id,
        selectedBpId || undefined,
      );
      setTransactions(res.items);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to load inventory ledger.',
      );
    } finally {
      setTxLoading(false);
    }
  }, [ctx, activeBranch, selectedBpId, onNotify]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const handleAdjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !selectedBpId) return;
    setBusy(true);
    try {
      await adminApi.adjustStock(ctx, activeBranch.id, {
        branchProductId: selectedBpId,
        transactionType: txType,
        quantityDelta: delta.trim(),
        idempotencyKey: generateIdempotencyKey('admin-inv'),
        note: note.trim() || undefined,
      });
      setDelta('');
      setNote('');
      await Promise.all([onReload(), loadTransactions()]);
      onNotify('success', 'Inventory ledger entry recorded.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Unable to record stock adjustment.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateThreshold = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch || !selectedBpId) return;
    setBusy(true);
    try {
      await adminApi.updateThreshold(
        ctx,
        activeBranch.id,
        selectedBpId,
        thresholdInput.trim() === '' ? null : thresholdInput.trim(),
      );
      await onReload();
      onNotify('success', 'Low stock threshold updated.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Unable to update threshold.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Inventory ledger</h1>
          <p className="page-subtitle">
            Every stock update writes an append-only ledger transaction with an idempotency key.
          </p>
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
          />
          Low stock only
        </label>
      </div>

      {!activeBranch ? (
        <section className="panel empty-state">Select a branch to view inventory balances.</section>
      ) : (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                Balances — {activeBranch.name} ({activeBranch.code})
              </h2>
              <span className="panel-meta tabular">{visibleBalances.length} items</span>
            </div>

            {visibleBalances.length === 0 ? (
              <div className="empty-state">
                {lowStockOnly ? 'No low stock items found.' : 'No inventory balances recorded yet.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>On hand</th>
                      <th>Reserved</th>
                      <th>Available</th>
                      <th>Alert</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleBalances.map((row) => (
                      <tr
                        key={row.id}
                        style={{
                          cursor: 'pointer',
                          background:
                            selectedBpId === row.branchProductId
                              ? 'var(--primary-soft)'
                              : undefined,
                        }}
                        onClick={() => {
                          setSelectedBpId(row.branchProductId);
                          setThresholdInput(row.lowStockThreshold ?? '');
                        }}
                      >
                        <td>
                          <div className="cell-primary">{row.productName}</div>
                          <div className="cell-secondary tabular">
                            {row.variantName ?? 'Standard'}
                            {row.sku ? ` · ${row.sku}` : ''}
                          </div>
                        </td>
                        <td className="tabular">{row.onHandQty}</td>
                        <td className="tabular cell-secondary">{row.reservedQty}</td>
                        <td className="tabular cell-primary">{row.availableQty}</td>
                        <td>
                          {row.isLowStock ? (
                            <span className="badge badge-red">Low stock</span>
                          ) : (
                            <span className="badge badge-green">Healthy</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                {selectedBalance ? selectedBalance.productName : 'Record adjustment'}
              </h2>
            </div>
            <div className="panel-body">
              {!selectedBalance ? (
                <div className="empty-state" style={{ padding: 16 }}>
                  Select any item row to adjust stock or edit its low-stock threshold.
                </div>
              ) : canAdjust ? (
                <>
                  <form
                    onSubmit={(e) => void handleAdjust(e)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                  >
                    <div className="field">
                      <label htmlFor="inv-type">Transaction type</label>
                      <select
                        id="inv-type"
                        value={txType}
                        onChange={(e) => setTxType(e.target.value as ManualTransactionType)}
                      >
                        {ADJUSTMENT_TYPES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="inv-delta">Quantity delta</label>
                      <input
                        id="inv-delta"
                        required
                        placeholder="e.g. 12 or -2.5"
                        value={delta}
                        onChange={(e) => setDelta(e.target.value)}
                      />
                      <span className="field-hint">
                        Current on hand: {selectedBalance.onHandQty}, reserved:{' '}
                        {selectedBalance.reservedQty}, available: {selectedBalance.availableQty}.
                      </span>
                    </div>
                    <div className="field">
                      <label htmlFor="inv-note">Note (optional)</label>
                      <input
                        id="inv-note"
                        placeholder="Supplier delivery #INV-204"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Record ledger entry
                    </button>
                  </form>

                  <form
                    onSubmit={(e) => void handleUpdateThreshold(e)}
                    style={{
                      borderTop: '1px solid var(--border)',
                      paddingTop: 14,
                      display: 'flex',
                      gap: 8,
                      alignItems: 'flex-end',
                    }}
                  >
                    <div className="field" style={{ flex: 1 }}>
                      <label htmlFor="inv-threshold">Low stock threshold</label>
                      <input
                        id="inv-threshold"
                        placeholder="Blank to clear"
                        value={thresholdInput}
                        onChange={(e) => setThresholdInput(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn" disabled={busy}>
                      Save
                    </button>
                  </form>
                </>
              ) : (
                <p className="field-hint">Read-only access (missing inventory.adjust).</p>
              )}
            </div>
          </section>
        </div>
      )}

      {activeBranch && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Ledger history {selectedBalance ? `— ${selectedBalance.productName}` : '(all items)'}
            </h2>
            {selectedBpId && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedBpId('')}
              >
                Show all items
              </button>
            )}
          </div>
          {txLoading ? (
            <div className="empty-state">Loading transactions…</div>
          ) : transactions.length === 0 ? (
            <div className="empty-state">No ledger entries found.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Delta</th>
                    <th>Note</th>
                    <th>Reference</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => {
                    const positive = !tx.quantityDelta.startsWith('-');
                    return (
                      <tr key={tx.id}>
                        <td>
                          <span className="badge badge-neutral">{tx.transactionType}</span>
                        </td>
                        <td
                          className="tabular"
                          style={{
                            fontWeight: 600,
                            color: positive ? 'var(--green-text)' : 'var(--red-text)',
                          }}
                        >
                          {positive ? `+${tx.quantityDelta}` : tx.quantityDelta}
                        </td>
                        <td>{tx.note ?? '—'}</td>
                        <td className="cell-secondary tabular">
                          {tx.referenceType ?? tx.idempotencyKey ?? '—'}
                        </td>
                        <td className="cell-secondary tabular">
                          {formatRelativeTime(tx.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
