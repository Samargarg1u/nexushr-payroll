import { useState, useEffect, useCallback } from 'react';
import { CalendarClock, Plus, Check, X, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api.js';

const STATUS_BADGES = {
  pending: 'badge-warning',
  approved: 'badge-success',
  rejected: 'badge-danger',
};

export default function ShiftsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [presets, setPresets] = useState([]);
  const [rosters, setRosters] = useState([]);
  const [requests, setRequests] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [assignModal, setAssignModal] = useState(false);
  const [assignForm, setAssignForm] = useState({
    employee_id: '',
    shift_name: 'General (09:00-17:30)',
    effective_from: new Date().toISOString().slice(0, 10),
    effective_to: '',
    notes: '',
  });

  const [reqModal, setReqModal] = useState(false);
  const [reqForm, setReqForm] = useState({
    requested_shift: 'Morning (07:00-15:30)',
    effective_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/shifts');
      setPresets(res.presets || []);
      setRosters(res.rosters || []);
      setRequests(res.requests || []);
      setEmployees(res.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAssignRoster = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await apiRequest('/shifts/rosters', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(assignForm.employee_id),
          shift_name: assignForm.shift_name,
          effective_from: assignForm.effective_from,
          effective_to: assignForm.effective_to || null,
          notes: assignForm.notes,
        }),
      });
      setAssignModal(false);
      setAssignForm({
        employee_id: '',
        shift_name: presets[0] || 'General (09:00-17:30)',
        effective_from: new Date().toISOString().slice(0, 10),
        effective_to: '',
        notes: '',
      });
      setMsg('Shift assigned and employee roster updated.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await apiRequest('/shifts/requests', {
        method: 'POST',
        body: JSON.stringify(reqForm),
      });
      setReqModal(false);
      setReqForm({
        requested_shift: presets[1] || 'Morning (07:00-15:30)',
        effective_date: new Date().toISOString().slice(0, 10),
        reason: '',
      });
      setMsg('Shift change request submitted for HR review.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReviewRequest = async (id, decision) => {
    setError('');
    setMsg('');
    try {
      await apiRequest(`/shifts/requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setMsg(`Shift change request ${decision}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const myRecord = employees.find((e) => e.id === user.id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>My Current Shift</span>
          </div>
          <div className="kpi-value" style={{ fontSize: 18 }}>{myRecord?.shift_name || user.shift_name || 'General (09:00-17:30)'}</div>
          <div className="kpi-meta">Active assigned schedule</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Roster Assignments</span>
          </div>
          <div className="kpi-value num">{rosters.length}</div>
          <div className="kpi-meta">Scheduled shift transitions</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Pending Shift Requests</span>
          </div>
          <div className="kpi-value num">{requests.filter((r) => r.status === 'pending').length}</div>
          <div className="kpi-meta">Swap / change approvals</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarClock size={17} color="var(--primary)" /> {isPrivileged ? 'Active Team Shift Roster' : 'My Shift Details'}
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setReqModal(true)}>
              <RefreshCw size={15} /> Request Shift Change
            </button>
            {isPrivileged && (
              <button type="button" className="btn btn-primary" onClick={() => setAssignModal(true)}>
                <Plus size={15} /> Assign Shift
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>Loading shift roster...</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Current Assigned Shift</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.first_name} {emp.last_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{emp.employee_code}</div>
                    </td>
                    <td>{emp.department_name || '—'}</td>
                    <td>
                      <span className="badge badge-primary">{emp.shift_name}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Shift Change Requests</h3>
          </div>
          {requests.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No shift change requests yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {isPrivileged && <th>Employee</th>}
                    <th>Requested Shift</th>
                    <th>Effective</th>
                    <th>Status</th>
                    {isPrivileged && <th className="text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      {isPrivileged && (
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.employee_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.reason}</div>
                        </td>
                      )}
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.requested_shift}</div>
                        {!isPrivileged && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.reason}</div>}
                      </td>
                      <td className="num">{r.effective_date}</td>
                      <td>
                        <span className={`badge ${STATUS_BADGES[r.status] || 'badge-neutral'}`}>{r.status}</span>
                      </td>
                      {isPrivileged && (
                        <td className="text-right">
                          {r.status === 'pending' ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => handleReviewRequest(r.id, 'approved')}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleReviewRequest(r.id, 'rejected')}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Reviewed</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Roster Schedule History</h3>
          </div>
          {rosters.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No roster updates logged yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Shift</th>
                    <th>Effective From</th>
                  </tr>
                </thead>
                <tbody>
                  {rosters.map((ro) => (
                    <tr key={ro.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{ro.employee_name}</div>
                        {ro.notes && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ro.notes}</div>}
                      </td>
                      <td>{ro.shift_name}</td>
                      <td className="num">
                        {ro.effective_from} {ro.effective_to ? `→ ${ro.effective_to}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {assignModal && (
        <div className="modal-backdrop" onClick={() => setAssignModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Assign Shift Roster</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssignModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAssignRoster}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Employee *</label>
                    <select
                      className="select"
                      required
                      value={assignForm.employee_id}
                      onChange={(e) => setAssignForm({ ...assignForm, employee_id: e.target.value })}
                    >
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Shift *</label>
                    <select
                      className="select"
                      value={assignForm.shift_name}
                      onChange={(e) => setAssignForm({ ...assignForm, shift_name: e.target.value })}
                    >
                      {presets.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Effective From *</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={assignForm.effective_from}
                      onChange={(e) => setAssignForm({ ...assignForm, effective_from: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Effective To (Optional)</label>
                    <input
                      className="input"
                      type="date"
                      value={assignForm.effective_to}
                      onChange={(e) => setAssignForm({ ...assignForm, effective_to: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Notes</label>
                    <input
                      className="input"
                      placeholder="e.g., Q4 support rotation"
                      value={assignForm.notes}
                      onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Assigning...' : 'Save Roster'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reqModal && (
        <div className="modal-backdrop" onClick={() => setReqModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Request Shift Change</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReqModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleRequestSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Requested Shift *</label>
                    <select
                      className="select"
                      value={reqForm.requested_shift}
                      onChange={(e) => setReqForm({ ...reqForm, requested_shift: e.target.value })}
                    >
                      {presets.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Effective Date *</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={reqForm.effective_date}
                      onChange={(e) => setReqForm({ ...reqForm, effective_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Reason *</label>
                    <textarea
                      className="input"
                      rows={3}
                      required
                      placeholder="Explain why you need this shift adjustment..."
                      value={reqForm.reason}
                      onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setReqModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
