'use client';

import { useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { hasPermission } from '../lib/format';
import type { Branch, RoleKey, StaffMember } from '../lib/types';
import { ActiveBadge } from './StatusBadge';

const ROLES: RoleKey[] = ['owner', 'manager', 'seller', 'delivery_staff'];

export function BranchesStaffView({
  ctx,
  permissions,
  branches,
  staff,
  onReload,
  onNotify,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  branches: Branch[];
  staff: StaffMember[];
  onReload: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}) {
  const canManageBranches = hasPermission(permissions, 'branch.manage');
  const canReadStaff = hasPermission(permissions, 'staff.read');
  const canManageStaff = hasPermission(permissions, 'staff.manage');

  const [busy, setBusy] = useState(false);

  // Branch create form
  const [brName, setBrName] = useState('');
  const [brCode, setBrCode] = useState('');
  const [brAddress, setBrAddress] = useState('');
  const [brPhone, setBrPhone] = useState('');

  // Staff create form
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stPassword, setStPassword] = useState('');
  const [stRole, setStRole] = useState<RoleKey>('seller');
  const [stBranches, setStBranches] = useState<string[]>([]);

  const toggleBranch = (id: string) =>
    setStBranches((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]));

  const handleCreateBranch = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createBranch(ctx, {
        name: brName.trim(),
        code: brCode.trim().toUpperCase(),
        address: brAddress.trim(),
        phone: brPhone.trim() || null,
      });
      setBrName('');
      setBrCode('');
      setBrAddress('');
      setBrPhone('');
      await onReload();
      onNotify('success', 'Branch created.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to create branch.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBranchActive = async (branch: Branch) => {
    setBusy(true);
    try {
      await adminApi.updateBranch(ctx, branch.id, { isActive: !branch.isActive });
      await onReload();
      onNotify('success', `${branch.name} marked ${branch.isActive ? 'inactive' : 'active'}.`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to update branch.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createStaff(ctx, {
        displayName: stName.trim(),
        email: stEmail.trim(),
        password: stPassword || undefined,
        role: stRole,
        branchIds: stRole === 'owner' ? [] : stBranches,
      });
      setStName('');
      setStEmail('');
      setStPassword('');
      setStBranches([]);
      await onReload();
      onNotify('success', 'Staff member added.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to add staff.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStaffStatus = async (member: StaffMember) => {
    setBusy(true);
    try {
      await adminApi.updateStaff(ctx, member.id, {
        status: member.status === 'active' ? 'suspended' : 'active',
      });
      await onReload();
      onNotify(
        'success',
        `${member.displayName} set to ${member.status === 'active' ? 'suspended' : 'active'}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to update staff.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Branches &amp; staff</h1>
          <p className="page-subtitle">
            Manage store locations and branch-scoped RBAC team assignments.
          </p>
        </div>
      </div>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Branches ({branches.length})</h2>
          </div>
          {branches.length === 0 ? (
            <div className="empty-state">No branches yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>Code</th>
                    <th>Status</th>
                    {canManageBranches && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => (
                    <tr key={branch.id}>
                      <td>
                        <div className="cell-primary">{branch.name}</div>
                        <div className="cell-secondary">{branch.address}</div>
                      </td>
                      <td className="tabular">{branch.code}</td>
                      <td>
                        <ActiveBadge active={branch.isActive} falseLabel="Inactive" />
                      </td>
                      {canManageBranches && (
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() => void handleToggleBranchActive(branch)}
                          >
                            {branch.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {canManageBranches && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Add branch</h2>
            </div>
            <form className="panel-body" onSubmit={(e) => void handleCreateBranch(e)}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="br-name">Name</label>
                  <input
                    id="br-name"
                    required
                    value={brName}
                    onChange={(e) => setBrName(e.target.value)}
                    placeholder="Dhanmondi Branch"
                  />
                </div>
                <div className="field">
                  <label htmlFor="br-code">Code</label>
                  <input
                    id="br-code"
                    required
                    value={brCode}
                    onChange={(e) => setBrCode(e.target.value)}
                    placeholder="DHA-01"
                  />
                </div>
                <div className="field span-2">
                  <label htmlFor="br-addr">Address</label>
                  <input
                    id="br-addr"
                    required
                    value={brAddress}
                    onChange={(e) => setBrAddress(e.target.value)}
                    placeholder="Road 27, Dhanmondi, Dhaka"
                  />
                </div>
                <div className="field span-2">
                  <label htmlFor="br-phone">Phone (optional)</label>
                  <input
                    id="br-phone"
                    value={brPhone}
                    onChange={(e) => setBrPhone(e.target.value)}
                    placeholder="+8801700000000"
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Create branch
              </button>
            </form>
          </section>
        )}
      </div>

      {canReadStaff && (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Staff members ({staff.length})</h2>
            </div>
            {staff.length === 0 ? (
              <div className="empty-state">No staff members found.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>Branches</th>
                      <th>Status</th>
                      {canManageStaff && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((member) => (
                      <tr key={member.id}>
                        <td>
                          <div className="cell-primary">{member.displayName}</div>
                          <div className="cell-secondary">
                            {member.email ?? member.phone ?? '—'}
                          </div>
                        </td>
                        <td>{member.roles.join(', ')}</td>
                        <td className="cell-secondary">
                          {member.roles.includes('owner')
                            ? 'All branches'
                            : member.branchIds.length === 0
                              ? 'Unassigned'
                              : member.branchIds
                                  .map(
                                    (id) =>
                                      branches.find((b) => b.id === id)?.code ?? id.slice(0, 6),
                                  )
                                  .join(', ')}
                        </td>
                        <td>
                          <ActiveBadge
                            active={member.status === 'active'}
                            trueLabel="Active"
                            falseLabel={member.status}
                          />
                        </td>
                        {canManageStaff && (
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={() => void handleToggleStaffStatus(member)}
                            >
                              {member.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canManageStaff && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Add staff member</h2>
              </div>
              <form className="panel-body" onSubmit={(e) => void handleCreateStaff(e)}>
                <div className="field">
                  <label htmlFor="st-name">Display name</label>
                  <input
                    id="st-name"
                    required
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-email">Email</label>
                  <input
                    id="st-email"
                    type="email"
                    required
                    value={stEmail}
                    onChange={(e) => setStEmail(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-pw">Initial password (optional, min 8 chars)</label>
                  <input
                    id="st-pw"
                    type="password"
                    minLength={8}
                    value={stPassword}
                    onChange={(e) => setStPassword(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-role">Role</label>
                  <select
                    id="st-role"
                    value={stRole}
                    onChange={(e) => setStRole(e.target.value as RoleKey)}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                {stRole !== 'owner' && branches.length > 0 && (
                  <div>
                    <span className="field-hint">Assigned branches</span>
                    <div className="chip-row" style={{ marginTop: 6 }}>
                      {branches.map((branch) => (
                        <button
                          key={branch.id}
                          type="button"
                          className={`chip ${stBranches.includes(branch.id) ? 'is-active' : ''}`}
                          onClick={() => toggleBranch(branch.id)}
                        >
                          {branch.code}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Add member
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </>
  );
}
