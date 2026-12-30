'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import {
  formatMoneyMinor,
  formatOrderStatus,
  formatPaymentLabel,
  formatRelativeTime,
  getNextOrderActions,
  hasPermission,
} from '../lib/format';
import type { Branch, MerchantOrderDetail, MerchantOrderRow, OrderStatus } from '../lib/types';
import { OrderStatusBadge } from './StatusBadge';

const STATUS_FILTERS: Array<{ value: OrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Preparing' },
  { value: 'ready_for_pickup', label: 'Ready' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function OrdersView({
  ctx,
  permissions,
  activeBranch,
  orders,
  onReload,
  onNotify,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  activeBranch: Branch | null;
  orders: MerchantOrderRow[];
  onReload: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}) {
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MerchantOrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [handoverCode, setHandoverCode] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

  const visibleOrders =
    filter === 'all' ? orders : orders.filter((order) => order.status === filter);

  const loadOrder = useCallback(
    async (orderId: string) => {
      if (!activeBranch) return;
      setDetailLoading(true);
      setConfirmCancel(false);
      setCancelReason('');
      setHandoverCode('');
      try {
        const res = await adminApi.getOrder(ctx, activeBranch.id, orderId);
        setDetail(res);
      } catch (err) {
        onNotify(
          'error',
          err instanceof ApiClientError ? err.message : 'Unable to load order details.',
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [ctx, activeBranch, onNotify],
  );

  useEffect(() => {
    if (selectedOrderId) {
      void loadOrder(selectedOrderId);
    } else {
      setDetail(null);
    }
  }, [selectedOrderId, loadOrder]);

  const handleTransition = async (
    target: Exclude<OrderStatus, 'pending'>,
    options: { reason?: string; code?: string } = {},
  ) => {
    if (!activeBranch || !detail) return;
    setBusy(true);
    try {
      await adminApi.transitionOrder(ctx, activeBranch.id, detail.order.id, {
        status: target,
        reason: options.reason?.trim() || undefined,
        handoverCode: options.code?.trim() || undefined,
      });
      await Promise.all([onReload(), loadOrder(detail.order.id)]);
      onNotify(
        'success',
        `Order #${detail.order.orderNumber} updated to ${formatOrderStatus(target)}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Order transition failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Orders</h1>
          <p className="page-subtitle">
            {activeBranch
              ? `Live fulfillment queue for ${activeBranch.name} (${activeBranch.code}).`
              : 'Select a branch to manage fulfillment orders.'}
          </p>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Filter orders by status">
        {STATUS_FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={`chip ${filter === item.value ? 'is-active' : ''}`}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!activeBranch ? (
        <section className="panel empty-state">Select a branch to view orders.</section>
      ) : (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Queue</h2>
              <span className="panel-meta tabular">{visibleOrders.length} orders</span>
            </div>
            {visibleOrders.length === 0 ? (
              <div className="empty-state">No orders match this status filter.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Total</th>
                      <th>Age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOrders.map((order) => (
                      <tr
                        key={order.id}
                        style={{
                          cursor: 'pointer',
                          background:
                            selectedOrderId === order.id ? 'var(--primary-soft)' : undefined,
                        }}
                        onClick={() => setSelectedOrderId(order.id)}
                      >
                        <td className="cell-primary tabular">#{order.orderNumber}</td>
                        <td className="cell-secondary">
                          {order.fulfillmentMethod === 'pickup' ? 'Pickup' : 'Delivery'}
                        </td>
                        <td>
                          <OrderStatusBadge status={order.status} />
                        </td>
                        <td className="tabular">
                          {formatMoneyMinor(order.totalMinor, order.currency)}
                        </td>
                        <td className="cell-secondary tabular">
                          {formatRelativeTime(order.createdAt)}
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
                {detail ? `Order #${detail.order.orderNumber}` : 'Order details'}
              </h2>
              {detail && <OrderStatusBadge status={detail.order.status} />}
            </div>

            {!selectedOrderId ? (
              <div className="empty-state">
                Select an order to inspect items and execute transitions.
              </div>
            ) : detailLoading || !detail ? (
              <div className="empty-state">Loading order…</div>
            ) : (
              <div className="panel-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span className="cell-secondary">
                    {detail.order.fulfillmentMethod === 'pickup'
                      ? 'Branch pickup'
                      : 'Home delivery'}
                  </span>
                  <span className="cell-primary">
                    {formatPaymentLabel(
                      detail.order.paymentStatus,
                      detail.order.paymentMethod,
                      detail.order.fulfillmentMethod,
                    )}
                  </span>
                </div>

                {detail.order.notes && (
                  <div className="banner banner-info" style={{ fontSize: 13 }}>
                    <span>Customer note: {detail.order.notes}</span>
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <strong style={{ fontSize: 13 }}>Items ({detail.items.length})</strong>
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: '8px 0 0',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    {detail.items.map((item) => (
                      <li
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 13,
                          gap: 10,
                        }}
                      >
                        <span>
                          <span className="tabular" style={{ fontWeight: 600 }}>
                            {item.quantity}×
                          </span>{' '}
                          {item.productName}
                          {item.variantName ? ` (${item.variantName})` : ''}
                        </span>
                        <span className="tabular">
                          {formatMoneyMinor(item.lineTotalMinor, detail.order.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px dashed var(--border-strong)',
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                  >
                    <span>Total</span>
                    <span className="tabular">
                      {formatMoneyMinor(detail.order.totalMinor, detail.order.currency)}
                    </span>
                  </div>
                </div>

                {/* Explicit fulfillment actions */}
                {(() => {
                  const actions = getNextOrderActions(
                    detail.order.status,
                    detail.order.fulfillmentMethod,
                  ).filter((action) => hasPermission(permissions, action.permission));
                  if (actions.length === 0) return null;

                  return (
                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      {actions.map((action) => {
                        if (action.requiresHandoverCode) {
                          return (
                            <div
                              key={action.target}
                              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                            >
                              <div className="field">
                                <label htmlFor="handover-code">
                                  Customer 6-digit handover code
                                </label>
                                <input
                                  id="handover-code"
                                  className="tabular"
                                  maxLength={6}
                                  inputMode="numeric"
                                  placeholder="000000"
                                  value={handoverCode}
                                  onChange={(e) =>
                                    setHandoverCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                                  }
                                />
                              </div>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busy || handoverCode.length !== 6}
                                onClick={() =>
                                  void handleTransition(action.target, { code: handoverCode })
                                }
                              >
                                {action.label}
                              </button>
                            </div>
                          );
                        }

                        if (action.destructive) {
                          if (!confirmCancel) {
                            return (
                              <button
                                key={action.target}
                                type="button"
                                className="btn btn-danger"
                                disabled={busy}
                                onClick={() => setConfirmCancel(true)}
                              >
                                {action.label}
                              </button>
                            );
                          }
                          return (
                            <div key={action.target} className="inline-confirm">
                              <div className="field">
                                <label htmlFor="cancel-reason">Cancellation reason</label>
                                <input
                                  id="cancel-reason"
                                  placeholder="Out of stock, customer requested…"
                                  value={cancelReason}
                                  onChange={(e) => setCancelReason(e.target.value)}
                                />
                              </div>
                              <div className="action-row">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busy}
                                  onClick={() => setConfirmCancel(false)}
                                >
                                  Keep order
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleTransition('cancelled', { reason: cancelReason })
                                  }
                                >
                                  Confirm cancellation
                                </button>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={action.target}
                            type="button"
                            className="btn btn-primary"
                            disabled={busy}
                            onClick={() => void handleTransition(action.target)}
                          >
                            {action.label}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Status history */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <strong style={{ fontSize: 13 }}>Timeline</strong>
                  <div className="timeline">
                    {detail.history.map((entry) => (
                      <div key={entry.id} className="timeline-item">
                        <span style={{ fontSize: 13, fontWeight: 600 }}>
                          {formatOrderStatus(entry.toStatus)}
                        </span>
                        <span className="cell-secondary tabular">
                          {new Date(entry.createdAt).toLocaleString()}
                          {entry.reason ? ` · ${entry.reason}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
