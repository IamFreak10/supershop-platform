'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { hasPermission } from '../lib/format';
import type {
  AuthUser,
  Branch,
  BranchProductRow,
  Category,
  InventoryBalanceRow,
  MembershipSummary,
  MerchantOrderRow,
  MerchantTenant,
  ProductSummary,
  StaffMember,
} from '../lib/types';
import { BranchesStaffView } from './BranchesStaffView';
import { CatalogView } from './CatalogView';
import {
  ClipboardIcon,
  CloseIcon,
  GridIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  PackageIcon,
  RefreshIcon,
  SettingsIcon,
  UsersIcon,
} from './Icons';
import { InventoryView } from './InventoryView';
import { LoginView } from './LoginView';
import { OrdersView } from './OrdersView';
import { OnboardingView } from './OnboardingView';
import { OverviewView } from './OverviewView';
import { PosView } from './PosView';
import { SettingsView } from './SettingsView';

type Tab = 'overview' | 'catalog' | 'inventory' | 'orders' | 'team' | 'pos' | 'settings';

export function AdminApp() {
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [activeTenantSlug, setActiveTenantSlug] = useState<string>('');
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [tab, setTab] = useState<Tab>('overview');
  const [menuOpen, setMenuOpen] = useState(false);

  const [tenant, setTenant] = useState<MerchantTenant | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [branchProducts, setBranchProducts] = useState<BranchProductRow[]>([]);
  const [inventory, setInventory] = useState<InventoryBalanceRow[]>([]);
  const [orders, setOrders] = useState<MerchantOrderRow[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.tenantSlug === activeTenantSlug) ?? memberships[0] ?? null,
    [memberships, activeTenantSlug],
  );
  const permissions = useMemo(() => activeMembership?.permissions ?? [], [activeMembership]);
  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) ?? branches[0] ?? null,
    [branches, activeBranchId],
  );
  const ctx: RequestContext = useMemo(
    () => ({ token, tenantSlug: activeMembership?.tenantSlug ?? null }),
    [token, activeMembership],
  );

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setNotice({ kind, text });
  }, []);

  const hydrateSession = useCallback(async (nextToken?: string | null) => {
    try {
      const me = await adminApi.me({ token: nextToken ?? null });
      setUser(me.user);
      setMemberships(me.memberships);
      setToken(nextToken ?? null);
      if (me.memberships[0]) {
        setActiveTenantSlug((prev) =>
          me.memberships.some((m) => m.tenantSlug === prev) ? prev : me.memberships[0]!.tenantSlug,
        );
      }
    } catch {
      setUser(null);
      setMemberships([]);
      setToken(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void hydrateSession(null);
  }, [hydrateSession]);

  const loadWorkspaceData = useCallback(async () => {
    if (!activeMembership) return;
    setLoadingData(true);
    setLoadError(null);
    const reqCtx: RequestContext = { token, tenantSlug: activeMembership.tenantSlug };
    try {
      const perms = activeMembership.permissions;
      const [tenantRes, branchRes, catRes, prodRes, staffRes] = await Promise.all([
        hasPermission(perms, 'tenant.read') ? adminApi.getTenant(reqCtx) : Promise.resolve(null),
        hasPermission(perms, 'branch.read') ? adminApi.listBranches(reqCtx) : Promise.resolve([]),
        hasPermission(perms, 'product.read')
          ? adminApi.listCategories(reqCtx)
          : Promise.resolve([]),
        hasPermission(perms, 'product.read') ? adminApi.listProducts(reqCtx) : Promise.resolve([]),
        hasPermission(perms, 'staff.read') ? adminApi.listStaff(reqCtx) : Promise.resolve([]),
      ]);

      setTenant(tenantRes);
      setBranches(branchRes);
      setCategories(catRes);
      setProducts(prodRes);
      setStaff(staffRes);

      const resolvedBranchId = branchRes.some((b) => b.id === activeBranchId)
        ? activeBranchId
        : (branchRes[0]?.id ?? '');
      if (resolvedBranchId !== activeBranchId) {
        setActiveBranchId(resolvedBranchId);
      }

      if (resolvedBranchId) {
        const [bpRes, invRes, ordRes] = await Promise.all([
          hasPermission(perms, 'product.read')
            ? adminApi.listBranchProducts(reqCtx, resolvedBranchId)
            : Promise.resolve([]),
          hasPermission(perms, 'inventory.read')
            ? adminApi.listInventory(reqCtx, resolvedBranchId)
            : Promise.resolve({ branchId: resolvedBranchId, items: [] }),
          hasPermission(perms, 'order.read')
            ? adminApi.listOrders(reqCtx, resolvedBranchId)
            : Promise.resolve({ items: [] }),
        ]);
        setBranchProducts(bpRes);
        setInventory(invRes.items);
        setOrders(ordRes.items);
      } else {
        setBranchProducts([]);
        setInventory([]);
        setOrders([]);
      }
    } catch (err) {
      setLoadError(
        err instanceof ApiClientError ? err.message : 'Unable to load merchant workspace data.',
      );
    } finally {
      setLoadingData(false);
    }
  }, [activeMembership, token, activeBranchId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleLogout = async () => {
    try {
      await adminApi.logout(ctx);
    } catch {
      // Clear local session regardless.
    }
    setUser(null);
    setToken(null);
    setMemberships([]);
    setTenant(null);
    setBranches([]);
    setProducts([]);
    setOrders([]);
    setInventory([]);
    setNotice(null);
  };

  if (booting) {
    return (
      <main className="login-shell">
        <div className="empty-state">Checking session…</div>
      </main>
    );
  }

  if (!user) {
    return <LoginView onAuthenticated={async (nextToken) => hydrateSession(nextToken)} />;
  }

  if (!activeMembership) {
    return (
      <OnboardingView
        ctx={{ token, tenantSlug: null }}
        onComplete={async () => {
          await hydrateSession(token);
        }}
        onLogout={handleLogout}
      />
    );
  }

  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const lowStockCount = inventory.filter((i) => i.isLowStock).length;

  const allNavItems: Array<{
    id: Tab;
    label: string;
    Icon: typeof GridIcon;
    visible: boolean;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', Icon: GridIcon, visible: true },
    {
      id: 'catalog',
      label: 'Catalog',
      Icon: PackageIcon,
      visible: hasPermission(permissions, 'product.read'),
    },
    {
      id: 'inventory',
      label: 'Inventory',
      Icon: LayersIcon,
      visible: hasPermission(permissions, 'inventory.read'),
      badge: lowStockCount,
    },
    {
      id: 'orders',
      label: 'Orders',
      Icon: ClipboardIcon,
      visible: hasPermission(permissions, 'order.read'),
      badge: pendingCount,
    },
    {
      id: 'team',
      label: 'Branches & staff',
      Icon: UsersIcon,
      visible:
        hasPermission(permissions, 'branch.read') || hasPermission(permissions, 'staff.read'),
    },
    {
      id: 'pos',
      label: 'POS & CSV',
      Icon: RefreshIcon,
      visible:
        hasPermission(permissions, 'inventory.read') ||
        hasPermission(permissions, 'inventory.adjust'),
    },
    {
      id: 'settings',
      label: 'Settings',
      Icon: SettingsIcon,
      visible: hasPermission(permissions, 'tenant.read'),
    },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  return (
    <div className="admin-shell">
      <div
        className={`sidebar-scrim ${menuOpen ? 'is-open' : ''}`}
        onClick={() => setMenuOpen(false)}
      />

      <aside className={`sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            {tenant?.logoUrl ? (
              <img src={tenant.logoUrl} alt="" />
            ) : (
              (tenant?.name ?? activeMembership.tenantName).slice(0, 1).toUpperCase()
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="sidebar-brand-title">{tenant?.name ?? activeMembership.tenantName}</p>
            <p className="sidebar-brand-sub">Merchant Admin</p>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map(({ id, label, Icon, badge }) => (
            <button
              key={id}
              type="button"
              className={`nav-btn ${tab === id ? 'is-active' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => {
                setTab(id);
                setMenuOpen(false);
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="nav-badge tabular">{badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <p className="user-name">{user.displayName}</p>
            <p className="user-role">{activeMembership.roles.join(', ')}</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void handleLogout()}>
            <LogOutIcon size={15} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Toggle navigation menu"
              onClick={() => setMenuOpen((curr) => !curr)}
            >
              <MenuIcon size={18} />
            </button>

            {memberships.length > 1 && (
              <select
                className="context-select"
                aria-label="Select store tenant"
                value={activeMembership.tenantSlug}
                onChange={(e) => {
                  setActiveTenantSlug(e.target.value);
                  setActiveBranchId('');
                }}
              >
                {memberships.map((m) => (
                  <option key={m.tenantId} value={m.tenantSlug}>
                    {m.tenantName}
                  </option>
                ))}
              </select>
            )}

            {branches.length > 0 && (
              <select
                className="context-select"
                aria-label="Select active branch"
                value={activeBranch?.id ?? ''}
                onChange={(e) => setActiveBranchId(e.target.value)}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} ({branch.code})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-sm"
              disabled={loadingData}
              onClick={() => void loadWorkspaceData()}
            >
              <RefreshIcon size={15} />
              {loadingData ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        <main className="content">
          {loadError && (
            <div className="banner banner-error" role="alert">
              <span>{loadError}</span>
              <button type="button" className="btn btn-sm" onClick={() => void loadWorkspaceData()}>
                Retry
              </button>
            </div>
          )}

          {notice && (
            <div
              className={`banner ${notice.kind === 'error' ? 'banner-error' : 'banner-success'}`}
              role={notice.kind === 'error' ? 'alert' : 'status'}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss notice"
                onClick={() => setNotice(null)}
              >
                <CloseIcon size={14} />
              </button>
            </div>
          )}

          {tab === 'overview' && (
            <OverviewView
              tenant={tenant}
              activeBranch={activeBranch}
              branches={branches}
              products={products}
              inventory={inventory}
              orders={orders}
              loading={loadingData}
              onNavigate={(nextTab) => setTab(nextTab)}
            />
          )}

          {tab === 'catalog' && (
            <CatalogView
              ctx={ctx}
              permissions={permissions}
              activeBranch={activeBranch}
              categories={categories}
              products={products}
              branchProducts={branchProducts}
              onReload={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {tab === 'inventory' && (
            <InventoryView
              ctx={ctx}
              permissions={permissions}
              activeBranch={activeBranch}
              balances={inventory}
              onReload={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {tab === 'orders' && (
            <OrdersView
              ctx={ctx}
              permissions={permissions}
              activeBranch={activeBranch}
              orders={orders}
              onReload={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {tab === 'team' && (
            <BranchesStaffView
              ctx={ctx}
              permissions={permissions}
              branches={branches}
              staff={staff}
              onReload={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {tab === 'pos' && (
            <PosView ctx={ctx} permissions={permissions} activeBranch={activeBranch} />
          )}

          {tab === 'settings' && (
            <SettingsView
              ctx={ctx}
              permissions={permissions}
              tenant={tenant}
              onReload={loadWorkspaceData}
              onNotify={notify}
            />
          )}
        </main>
      </div>
    </div>
  );
}
