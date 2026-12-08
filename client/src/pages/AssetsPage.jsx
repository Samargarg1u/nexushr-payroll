import { useState, useEffect, useCallback } from 'react';
import { Laptop, Plus, UserCheck, RotateCcw, Wrench, X } from 'lucide-react';
import { apiRequest } from '../api';

const CATEGORIES = [
  { value: 'laptop', label: 'Laptop / Workstation' },
  { value: 'monitor', label: 'Monitor / Display' },
  { value: 'phone', label: 'Mobile Phone' },
  { value: 'badge', label: 'Access Badge / Keycard' },
  { value: 'accessory', label: 'Accessory / Peripheral' },
];

const STATUS_BADGES = {
  available: 'badge-success',
  assigned: 'badge-primary',
  maintenance: 'badge-warning',
  retired: 'badge-neutral',
};

export default function AssetsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [assets, setAssets] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    asset_tag: '',
    name: '',
    category: 'laptop',
    serial_number: '',
    assigned_to: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const [assignModal, setAssignModal] = useState(null);
  const [assignForm, setAssignForm] = useState({ assigned_to: '', status: 'assigned', notes: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (categoryFilter) qs.set('category', categoryFilter);
      const query = qs.toString() ? `?${qs.toString()}` : '';

      const [assetRes, empRes] = await Promise.all([
        apiRequest(`/assets${query}`),
        isPrivileged ? apiRequest('/employees?status=active') : Promise.resolve({ employees: [] }),
      ]);
      setAssets(assetRes.assets || []);
      setEmployees(empRes.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, isPrivileged]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/assets', {
        method: 'POST',
        body: JSON.stringify({
          asset_tag: form.asset_tag || undefined,
          name: form.name,
          category: form.category,
          serial_number: form.serial_number || null,
          assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
          notes: form.notes || null,
        }),
      });
      setCreateOpen(false);
      setForm({ asset_tag: '', name: '', category: 'laptop', serial_number: '', assigned_to: '', notes: '' });
      setMsg('Asset added to inventory.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openAssignModal = (asset) => {
    setAssignModal(asset);
    setAssignForm({
      assigned_to: asset.assigned_to ? String(asset.assigned_to) : '',
      status: asset.status,
      notes: asset.notes || '',
    });
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModal) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/assets/${assignModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          assigned_to: assignForm.assigned_to ? Number(assignForm.assigned_to) : null,
          status: assignForm.assigned_to ? 'assigned' : assignForm.status === 'assigned' ? 'available' : assignForm.status,
          notes: assignForm.notes || null,
        }),
      });
      setAssignModal(null);
      setMsg('Asset assignment updated.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickReturn = async (asset) => {
    setError('');
    try {
      await apiRequest(`/assets/${asset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigned_to: null, status: 'available' }),
      });
      setMsg(`Returned ${asset.asset_tag} to available inventory.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const totalCount = assets.length;
  const assignedCount = assets.filter((a) => a.status === 'assigned').length;
  const availableCount = assets.filter((a) => a.status === 'available').length;
  const maintenanceCount = assets.filter((a) => a.status === 'maintenance').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && (
        <div className="badge badge-danger" style={{ padding: '10px 14px', borderRadius: 8 }}>
          {error}
        </div>
      )}
      {msg && (
        <div className="badge badge-success" style={{ padding: '10px 14px', borderRadius: 8 }}>
          {msg}
        </div>
      )}

      <div className={`grid ${isPrivileged ? 'grid-4' : 'grid-2'}`}>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>{isPrivileged ? 'Total Tracked Assets' : 'Assigned To Me'}</span>
          </div>
          <div className="kpi-value num">{totalCount}</div>
          <div className="kpi-meta">Hardware, badges & gear</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Currently Issued</span>
          </div>
          <div className="kpi-value num">{assignedCount}</div>
          <div className="kpi-meta">Active employee custody</div>
        </div>
        {isPrivileged && (
          <>
            <div className="card kpi-card">
              <div className="kpi-top">
                <span>In Stock / Available</span>
              </div>
              <div className="kpi-value num">{availableCount}</div>
              <div className="kpi-meta">Ready for onboarding</div>
            </div>
            <div className="card kpi-card">
              <div className="kpi-top">
                <span>Under Maintenance</span>
              </div>
              <div className="kpi-value num">{maintenanceCount}</div>
              <div className="kpi-meta">Repair or inspection</div>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Laptop size={17} color="var(--primary)" /> {isPrivileged ? 'Company Asset Inventory' : 'My Assigned Equipment'}
          </h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="available">Available</option>
              <option value="assigned">Assigned</option>
              <option value="maintenance">Maintenance</option>
              <option value="retired">Retired</option>
            </select>
            {isPrivileged && (
              <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus size={15} /> Add Asset
              </button>
            )}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Asset Tag</th>
                <th>Item & Serial</th>
                <th>Category</th>
                <th>Assigned Employee</th>
                <th>Assigned Date</th>
                <th>Status</th>
                {isPrivileged && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    Loading assets...
                  </td>
                </tr>
              ) : assets.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No equipment records found.
                  </td>
                </tr>
              ) : (
                assets.map((asset) => (
                  <tr key={asset.id}>
                    <td className="num" style={{ fontWeight: 700 }}>{asset.asset_tag}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{asset.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        S/N: {asset.serial_number || '—'} {asset.notes ? `• ${asset.notes}` : ''}
                      </div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{asset.category}</td>
                    <td>
                      {asset.assignee_name ? (
                        <div>
                          <div style={{ fontWeight: 600 }}>{asset.assignee_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {asset.assignee_code} {asset.assignee_department ? `• ${asset.assignee_department}` : ''}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Unassigned</span>
                      )}
                    </td>
                    <td className="num">{asset.assigned_date || '—'}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGES[asset.status] || 'badge-neutral'}`} style={{ textTransform: 'capitalize' }}>
                        {asset.status}
                      </span>
                    </td>
                    {isPrivileged && (
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openAssignModal(asset)}
                            title="Assign or update status"
                          >
                            {asset.assigned_to ? <Wrench size={13} /> : <UserCheck size={13} />} Manage
                          </button>
                          {asset.assigned_to && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleQuickReturn(asset)}
                              title="Mark returned to inventory"
                            >
                              <RotateCcw size={13} /> Return
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Register Company Asset</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Asset Name *</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., MacBook Pro 14 M3"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Category</label>
                    <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Asset Tag (Auto if blank)</label>
                    <input
                      className="input"
                      placeholder="e.g., AST-015"
                      value={form.asset_tag}
                      onChange={(e) => setForm({ ...form, asset_tag: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Serial Number</label>
                    <input
                      className="input"
                      placeholder="Manufacturer S/N"
                      value={form.serial_number}
                      onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Assign To Employee (Optional)</label>
                    <select className="select" value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}>
                      <option value="">Keep in Available Inventory</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Notes / Condition</label>
                    <input
                      className="input"
                      placeholder="e.g., Includes USB-C dock & charger"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {assignModal && (
        <div className="modal-backdrop" onClick={() => setAssignModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Manage {assignModal.asset_tag} — {assignModal.name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssignModal(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Assigned Employee</label>
                    <select
                      className="select"
                      value={assignForm.assigned_to}
                      onChange={(e) =>
                        setAssignForm({
                          ...assignForm,
                          assigned_to: e.target.value,
                          status: e.target.value ? 'assigned' : 'available',
                        })
                      }
                    >
                      <option value="">Unassigned (In Stock)</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!assignForm.assigned_to && (
                    <div className="form-field full">
                      <label className="form-label">Inventory Status</label>
                      <select
                        className="select"
                        value={assignForm.status}
                        onChange={(e) => setAssignForm({ ...assignForm, status: e.target.value })}
                      >
                        <option value="available">Available</option>
                        <option value="maintenance">Maintenance / Repair</option>
                        <option value="retired">Retired / Decommissioned</option>
                      </select>
                    </div>
                  )}
                  <div className="form-field full">
                    <label className="form-label">Notes</label>
                    <input
                      className="input"
                      value={assignForm.notes}
                      onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Updating...' : 'Update Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
