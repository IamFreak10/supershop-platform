'use client';

import { formatMoneyMinor, formatRelativeTime } from '../lib/format';
import type {
  Branch,
  InventoryBalanceRow,
  MerchantOrderRow,
  MerchantTenant,
  ProductSummary,
} from '../lib/types';
import { OrderStatusBadge } from './StatusBadge';

export function OverviewView({
  tenant,
  activeBranch,
  branches,
  products,
  inventory,
  orders,
  loading,
  onNavigate,
}: {
  tenant: MerchantTenant | null;
  activeBranch: Branch | null;
  branches: Branch[];
  products: ProductSummary[];
  inventory: InventoryBalanceRow[];
  orders: MerchantOrderRow[];
  loading: boolean;
  onNavigate: (tab: 'catalog' | 'inventory' | 'orders' | 'team' | 'settings') => void;
}) {
  const activeOrders = orders.filter(
    (order) => order.status !== 'completed' && order.status !== 'cancelled',
  );
  const pendingOrders = orders.filter((order) => order.status === 'pending');
  const lowStockItems = inventory.filter((row) => row.isLowStock);
  const activeProducts = products.filter((p) => p.isActive);
  const activeBranches = branches.filter((b) => b.isActive);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{tenant?.name ?? 'Store overview'}</h1>
          <p className="page-subtitle">
            {activeBranch
              ? `Active branch: ${activeBranch.name} (${activeBranch.code})`
              : 'Select a branch to inspect stock balances and live orders.'}
          </p>
        </div>
        <div className="action-row">
          <button type="button" className="btn" onClick={() => onNavigate('catalog')}>
            Manage catalog
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('orders')}>
            Open order queue
          </button>
        </div>
      </div>

      <section className="kpi-strip" aria-label="Store metrics">
        <div className="kpi-card">
          <span className="kpi-label">Active orders</span>
          <span className="kpi-value tabular">{loading ? '—' : activeOrders.length}</span>
          <span className="kpi-note tabular">{pendingOrders.length} pending confirmation</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Low stock alerts</span>
          <span className="kpi-value tabular">{loading ? '—' : lowStockItems.length}</span>
          <span className="kpi-note">
            {activeBranch ? `In ${activeBranch.code}` : 'No branch selected'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active products</span>
          <span className="kpi-value tabular">{loading ? '—' : activeProducts.length}</span>
          <span className="kpi-note tabular">{products.length} total in catalog</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active branches</span>
          <span className="kpi-value tabular">{loading ? '—' : activeBranches.length}</span>
          <span className="kpi-note">{tenant?.timezone ?? 'Asia/Dhaka'}</span>
        </div>
      </section>

      <div className="two-col">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Recent orders</h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate('orders')}
            >
              View all
            </button>
          </div>
          {activeOrders.length === 0 ? (
            <div className="empty-state">
              <span>No active orders in this branch yet.</span>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Age</th>
                  </tr>
                </thead>
                <tbody>
                  {activeOrders.slice(0, 6).map((order) => (
                    <tr key={order.id}>
                      <td className="cell-primary tabular">#{order.orderNumber}</td>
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
            <h2 className="panel-title">Low stock watch</h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate('inventory')}
            >
              Adjust stock
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="empty-state">
              <span>No low stock items in the active branch.</span>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Available</th>
                    <th>Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockItems.slice(0, 6).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="cell-primary">{item.productName}</div>
                        <div className="cell-secondary tabular">
                          {item.variantName ?? 'Standard'}
                          {item.sku ? ` · ${item.sku}` : ''}
                        </div>
                      </td>
                      <td className="tabular" style={{ color: 'var(--red-text)', fontWeight: 600 }}>
                        {item.availableQty}
                      </td>
                      <td className="tabular cell-secondary">{item.lowStockThreshold ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
