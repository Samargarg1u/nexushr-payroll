import React, { useEffect, useState } from 'react';
import { Plus, Search, Pencil, UserCheck, UserX, Building, KeyRound, Download, TrendingUp, Printer, Network, List, X } from 'lucide-react';
import { apiRequest, formatCurrency, downloadCsv, getCurrencySymbol } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';

const SHIFT_OPTIONS = [
  'General (09:00-17:30)',
  'Morning (07:00-15:30)',
  'Evening (14:00-22:30)',
  'Night (22:00-06:00)',
];

const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  password: '',
  role: 'employee',
  department_id: '',
  designation: '',
  shift_name: 'General (09:00-17:30)',
  manager_id: '',
  date_of_birth: '',
  employment_type: 'full_time',
  status: 'active',
  join_date: new Date().toISOString().slice(0, 10),
  phone: '',
  bank_account_last4: '',
  tax_id: '',
  base_salary: 4000,
  hra: 1200,
  transport_allowance: 300,
  special_allowance: 500,
  pf_rate: 0.12,
  health_insurance: 150,
  revision_reason: '',
};

export default function EmployeesPage({ user, branding }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });

  const [resetModalEmp, setResetModalEmp] = useState(null);
  const [resetPassword, setResetPassword] = useState('');

  const [revModalData, setRevModalData] = useState(null);
  const [printRevLetter, setPrintRevLetter] = useState(null);
  const [viewMode, setViewMode] = useState('list');
  const [orgNodes, setOrgNodes] = useState([]);

  async function loadData() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (deptFilter) params.set('department_id', deptFilter);
      if (statusFilter) params.set('status', statusFilter);

      const [empRes, deptRes, orgRes] = await Promise.all([
        apiRequest(`/employees?${params.toString()}`),
        apiRequest('/employees/departments'),
        apiRequest('/employees/org-chart'),
      ]);
      setEmployees(empRes.employees || []);
      setDepartments(deptRes.departments || []);
      setOrgNodes(orgRes.nodes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [deptFilter, statusFilter]);

  function openCreateModal() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      department_id: departments[0]?.id || '',
    });
    setModalOpen(true);
  }

  function openEditModal(emp) {
    setEditingId(emp.id);
    setForm({
      employee_code: emp.employee_code || '',
      first_name: emp.first_name || '',
      last_name: emp.last_name || '',
      email: emp.email || '',
      role: emp.role || 'employee',
      department_id: emp.department_id || '',
      designation: emp.designation || '',
      shift_name: emp.shift_name || 'General (09:00-17:30)',
      manager_id: emp.manager_id || '',
      date_of_birth: emp.date_of_birth || '',
      employment_type: emp.employment_type || 'full_time',
      status: emp.status || 'active',
      join_date: emp.join_date || '2026-01-01',
      phone: emp.phone || '',
      bank_account_last4: emp.bank_account_last4 || '',
      tax_id: emp.tax_id || '',
      base_salary: emp.base_salary ?? 4000,
      hra: emp.hra ?? 0,
      transport_allowance: emp.transport_allowance ?? 0,
      special_allowance: emp.special_allowance ?? 0,
      pf_rate: emp.pf_rate ?? 0.12,
      health_insurance: emp.health_insurance ?? 150,
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editingId) {
        await apiRequest(`/employees/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setSuccess('Employee record updated.');
      } else {
        await apiRequest('/employees', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setSuccess('New employee onboarded with default 2026 leave balances.');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusToggle(emp) {
    const nextStatus = emp.status === 'active' ? 'terminated' : 'active';
    setError('');
    try {
      await apiRequest(`/employees/${emp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccess(`${emp.first_name} ${emp.last_name} marked ${nextStatus}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateDept(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/employees/departments', {
        method: 'POST',
        body: JSON.stringify(deptForm),
      });
      setDeptForm({ name: '', code: '' });
      setDeptModalOpen(false);
      setSuccess('Department created.');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResetPasswordSubmit(e) {
    e.preventDefault();
    if (!resetModalEmp) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/employees/${resetModalEmp.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      setSuccess(`Password reset for ${resetModalEmp.first_name} ${resetModalEmp.last_name}.`);
      setResetModalEmp(null);
      setResetPassword('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function openRevisionsModal(emp) {
    setError('');
    try {
      const res = await apiRequest(`/employees/${emp.id}/revisions`);
      setRevModalData(res);
      setPrintRevLetter(null);
    } catch (err) {
      setError(err.message);
    }
  }

  const isFixedPrimaryAdmin = Boolean(editingId && form.employee_code === 'EMP-001' && form.role === 'admin');

  function renderOrgBranch(parentId = null, depth = 0) {
    const children = orgNodes.filter((n) => (n.manager_id || null) === parentId);
    if (children.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginLeft: depth > 0 ? 28 : 0, paddingLeft: depth > 0 ? 16 : 0, borderLeft: depth > 0 ? '2px dashed var(--border-strong)' : 'none' }}>
        {children.map((node) => (
          <div key={node.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: depth === 0 ? 'var(--primary-soft)' : 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  {node.first_name} {node.last_name}{' '}
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>({node.employee_code})</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {node.designation} · {node.department_name || 'Organization'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span className="badge badge-neutral">{node.shift_name}</span>
                <span className={`badge ${node.role === 'admin' ? 'badge-primary' : node.role === 'hr' ? 'badge-info' : 'badge-neutral'}`}>
                  {node.role}
                </span>
              </div>
            </div>
            {renderOrgBranch(node.id, depth + 1)}
          </div>
        ))}
      </div>
    );
  }

  const totalPackage =
    Number(form.base_salary || 0) +
    Number(form.hra || 0) +
    Number(form.transport_allowance || 0) +
    Number(form.special_allowance || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, flex: 1 }}>
            <div style={{ position: 'relative', minWidth: 240, flex: '1 1 240px', maxWidth: 340 }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Search name, email, code, role..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadData()}
              />
            </div>

            <select
              className="select"
              style={{ width: 190 }}
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.headcount})
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="on_leave">On Leave</option>
              <option value="terminated">Terminated</option>
            </select>

            <button type="button" className="btn btn-secondary" onClick={loadData}>
              Search
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', border: '1px solid var(--border-strong)', borderRadius: 6, overflow: 'hidden' }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: 0 }}
                onClick={() => setViewMode('list')}
              >
                <List size={14} /> Directory
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === 'org' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: 0 }}
                onClick={() => setViewMode('org')}
              >
                <Network size={14} /> Org Chart
              </button>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                downloadCsv(
                  'employees.csv',
                  ['Code', 'First Name', 'Last Name', 'Email', 'Role', 'Department', 'Designation', 'Join Date', 'Status', ...(isPrivileged ? ['Monthly Gross'] : [])],
                  employees.map((e) => [
                    e.employee_code,
                    e.first_name,
                    e.last_name,
                    e.email,
                    e.role,
                    e.department_name || '',
                    e.designation,
                    e.join_date,
                    e.status,
                    ...(isPrivileged ? [(e.base_salary || 0) + (e.hra || 0) + (e.transport_allowance || 0) + (e.special_allowance || 0)] : []),
                  ])
                )
              }
            >
              <Download size={15} />
              Export CSV
            </button>
            {isPrivileged && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setDeptModalOpen(true)}>
                  <Building size={15} />
                  Departments
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={15} />
                  Add Employee
                </button>
              </>
            )}
          </div>
        </div>

        {viewMode === 'org' ? (
          <div style={{ paddingTop: 6 }}>
            {orgNodes.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                No active employees in org chart.
              </div>
            ) : (
              renderOrgBranch(null, 0)
            )}
          </div>
        ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Role</th>
                <th>Join Date</th>
                <th>Status</th>
                {isPrivileged && <th className="text-right">Monthly Gross</th>}
                {isPrivileged && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Loading directory...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No employees matched your filters.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => {
                  const monthlyGross =
                    (emp.base_salary || 0) +
                    (emp.hra || 0) +
                    (emp.transport_allowance || 0) +
                    (emp.special_allowance || 0);
                  return (
                    <tr key={emp.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {emp.first_name} {emp.last_name}{' '}
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
                            ({emp.employee_code})
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {emp.designation} · {emp.email}
                        </div>
                      </td>
                      <td>{emp.department_name || '—'}</td>
                      <td>
                        <span
                          className={`badge ${
                            emp.role === 'admin'
                              ? 'badge-primary'
                              : emp.role === 'hr'
                              ? 'badge-info'
                              : 'badge-neutral'
                          }`}
                        >
                          {emp.role}
                        </span>
                      </td>
                      <td className="num">{emp.join_date}</td>
                      <td>
                        <span
                          className={`badge ${
                            emp.status === 'active'
                              ? 'badge-success'
                              : emp.status === 'on_leave'
                              ? 'badge-warning'
                              : 'badge-danger'
                          }`}
                        >
                          {emp.status.replace('_', ' ')}
                        </span>
                      </td>
                      {isPrivileged && (
                        <td className="text-right num" style={{ fontWeight: 600 }}>
                          {formatCurrency(monthlyGross)}
                        </td>
                      )}
                      {isPrivileged && (
                        <td className="text-right">
                          {emp.role === 'admin' && user.role !== 'admin' ? (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Admin Protected</span>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditModal(emp)}
                                title="Edit Employee & Compensation"
                              >
                                <Pencil size={13} />
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openRevisionsModal(emp)}
                                title="Salary Revision History"
                              >
                                <TrendingUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setResetModalEmp(emp);
                                  setResetPassword('');
                                }}
                                title="Reset Employee Password"
                              >
                                <KeyRound size={13} />
                              </button>
                              {emp.id !== user.id && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${emp.status === 'active' ? 'btn-ghost' : 'btn-success'}`}
                                  onClick={() => handleStatusToggle(emp)}
                                  title={emp.status === 'active' ? 'Deactivate' : 'Reactivate'}
                                >
                                  {emp.status === 'active' ? <UserX size={14} /> : <UserCheck size={14} />}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{editingId ? 'Edit Employee & Salary' : 'Onboard New Employee'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">First Name</label>
                    <input
                      className="input"
                      required
                      value={form.first_name}
                      onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Last Name</label>
                    <input
                      className="input"
                      required
                      value={form.last_name}
                      onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">
                      Work Email {isFixedPrimaryAdmin && <span style={{ color: 'var(--primary)' }}>(Fixed & Locked)</span>}
                    </label>
                    <input
                      className="input"
                      type="email"
                      required
                      disabled={isFixedPrimaryAdmin}
                      style={isFixedPrimaryAdmin ? { background: 'var(--bg-subtle)', fontWeight: 600 } : undefined}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>
                  {!editingId && (
                    <div className="form-field">
                      <label className="form-label">Initial Login Password (min 6 chars)</label>
                      <input
                        className="input"
                        type="password"
                        required
                        minLength={6}
                        placeholder="Set initial password"
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                      />
                    </div>
                  )}
                  <div className="form-field">
                    <label className="form-label">Designation</label>
                    <input
                      className="input"
                      required
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Department</label>
                    <select
                      className="select"
                      required
                      value={form.department_id}
                      onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">System Role</label>
                    <select
                      className="select"
                      value={form.role}
                      disabled={user.role !== 'admin' || isFixedPrimaryAdmin}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    >
                      <option value="employee">Employee</option>
                      <option value="hr">HR Manager</option>
                      {user.role === 'admin' && <option value="admin">Admin</option>}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Join Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={form.join_date}
                      onChange={(e) => setForm({ ...form, join_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Work Shift</label>
                    <select
                      className="select"
                      value={form.shift_name}
                      onChange={(e) => setForm({ ...form, shift_name: e.target.value })}
                    >
                      {SHIFT_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Reporting Manager</label>
                    <select
                      className="select"
                      value={form.manager_id}
                      onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                    >
                      <option value="">None (Top Level)</option>
                      {employees
                        .filter((e) => e.id !== editingId)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.first_name} {e.last_name} ({e.designation})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Date of Birth (Optional)</label>
                    <input
                      className="input"
                      type="date"
                      value={form.date_of_birth}
                      onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Phone</label>
                    <input
                      className="input"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Bank Last 4 Digits</label>
                    <input
                      className="input"
                      maxLength={4}
                      value={form.bank_account_last4}
                      onChange={(e) => setForm({ ...form, bank_account_last4: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Tax ID</label>
                    <input
                      className="input"
                      value={form.tax_id}
                      onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                    />
                  </div>

                  <div className="form-field full" style={{ marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>Monthly Compensation Structure</span>
                      <span className="badge badge-primary num">
                        Fixed Gross: {formatCurrency(totalPackage)} / mo
                      </span>
                    </div>
                  </div>

                  <div className="form-field">
                    <label className="form-label">Basic Salary ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="50"
                      required
                      value={form.base_salary}
                      onChange={(e) => setForm({ ...form, base_salary: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Housing Allowance / HRA ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="50"
                      value={form.hra}
                      onChange={(e) => setForm({ ...form, hra: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Transport Allowance ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="25"
                      value={form.transport_allowance}
                      onChange={(e) => setForm({ ...form, transport_allowance: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Special Allowance ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="25"
                      value={form.special_allowance}
                      onChange={(e) => setForm({ ...form, special_allowance: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">PF Rate (e.g. 0.12 = 12%)</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max="0.5"
                      step="0.01"
                      value={form.pf_rate}
                      onChange={(e) => setForm({ ...form, pf_rate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Health Insurance Deduction ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="10"
                      value={form.health_insurance}
                      onChange={(e) => setForm({ ...form, health_insurance: Number(e.target.value) })}
                    />
                  </div>
                  {editingId && (
                    <div className="form-field full">
                      <label className="form-label">Salary Revision Reason (logged if pay changed)</label>
                      <input
                        className="input"
                        placeholder="e.g., Annual appraisal 2026 / Promotion"
                        value={form.revision_reason || ''}
                        onChange={(e) => setForm({ ...form, revision_reason: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deptModalOpen && (
        <div className="modal-backdrop" onClick={() => setDeptModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Manage Departments</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeptModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateDept}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Department Name</th>
                        <th className="text-right">Headcount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departments.map((d) => (
                        <tr key={d.id}>
                          <td className="num" style={{ fontWeight: 600 }}>{d.code}</td>
                          <td>{d.name}</td>
                          <td className="text-right num">{d.headcount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="form-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="form-field">
                    <label className="form-label">New Department Name</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., Customer Success"
                      value={deptForm.name}
                      onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Short Code</label>
                    <input
                      className="input"
                      required
                      maxLength={8}
                      placeholder="e.g., CS"
                      value={deptForm.code}
                      onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setDeptModalOpen(false)}>
                  Close
                </button>
                <button type="submit" className="btn btn-primary">
                  Add Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetModalEmp && (
        <div className="modal-backdrop" onClick={() => setResetModalEmp(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Reset Password — {resetModalEmp.first_name} {resetModalEmp.last_name}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResetModalEmp(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleResetPasswordSubmit}>
              <div className="modal-body">
                <div className="form-field">
                  <label className="form-label">New Password (min 6 chars)</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Enter temporary password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setResetModalEmp(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {revModalData && (
        <div className="modal-backdrop" onClick={() => setRevModalData(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 className="modal-title">
                Salary Revision History — {revModalData.employee.first_name} {revModalData.employee.last_name}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                {printRevLetter && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                    <Printer size={14} /> Print Appraisal Letter
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevModalData(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="modal-body payslip-print-area">
              {printRevLetter ? (
                <div className="payslip-sheet">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: '2px solid #0f172a', paddingBottom: 12, marginBottom: 18 }}>
                    <BrandLogo branding={branding} size={38} />
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 700 }}>{branding?.company_legal_name || 'NexusHR Systems Inc.'}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Compensation Revision & Appraisal Letter</div>
                    </div>
                  </div>
                  <p style={{ fontSize: 13.5 }}><strong>Date:</strong> {printRevLetter.effective_date}</p>
                  <p style={{ fontSize: 13.5 }}>
                    Dear <strong>{revModalData.employee.first_name} {revModalData.employee.last_name}</strong> ({revModalData.employee.employee_code}),
                  </p>
                  <p style={{ fontSize: 13.5, lineHeight: 1.6 }}>
                    We are pleased to confirm your compensation revision ({printRevLetter.reason || 'Performance Appraisal'}), effective <strong>{printRevLetter.effective_date}</strong>:
                  </p>
                  <table style={{ margin: '16px 0' }}>
                    <thead>
                      <tr>
                        <th>Component</th>
                        <th className="text-right">Previous</th>
                        <th className="text-right">Revised</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Monthly Basic Salary</td>
                        <td className="text-right num">{formatCurrency(printRevLetter.old_base)}</td>
                        <td className="text-right num">{formatCurrency(printRevLetter.new_base)}</td>
                      </tr>
                      <tr style={{ fontWeight: 700 }}>
                        <td>Total Monthly Fixed Gross</td>
                        <td className="text-right num">{formatCurrency(printRevLetter.old_gross)}</td>
                        <td className="text-right num">{formatCurrency(printRevLetter.new_gross)} ({printRevLetter.hike_percent >= 0 ? '+' : ''}{printRevLetter.hike_percent}%)</td>
                      </tr>
                    </tbody>
                  </table>
                  <p style={{ fontSize: 13, color: '#475569' }}>
                    Authorized by {printRevLetter.changed_by_name || 'HR / Management'}.
                  </p>
                  <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => setPrintRevLetter(null)}>
                    ← Back to Revision History
                  </button>
                </div>
              ) : revModalData.revisions.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                  No salary revisions logged yet. Edit compensation to record a revision.
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Effective Date</th>
                        <th className="text-right">Old Gross</th>
                        <th className="text-right">New Gross</th>
                        <th className="text-right">Change</th>
                        <th>Reason</th>
                        <th className="text-right">Letter</th>
                      </tr>
                    </thead>
                    <tbody>
                      {revModalData.revisions.map((rev) => (
                        <tr key={rev.id}>
                          <td className="num">{rev.effective_date}</td>
                          <td className="text-right num">{formatCurrency(rev.old_gross)}</td>
                          <td className="text-right num" style={{ fontWeight: 700 }}>{formatCurrency(rev.new_gross)}</td>
                          <td className="text-right num">
                            <span className={`badge ${rev.hike_percent >= 0 ? 'badge-success' : 'badge-danger'}`}>
                              {rev.hike_percent >= 0 ? '+' : ''}{rev.hike_percent}%
                            </span>
                          </td>
                          <td>{rev.reason || '—'}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setPrintRevLetter(rev)}
                            >
                              <Printer size={13} /> Letter
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
