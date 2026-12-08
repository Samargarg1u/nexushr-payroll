import React, { useEffect, useState } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { apiRequest, formatCurrency } from '../api.js';

export default function AdvancesPage({ user }) {
  const isAdmin = user.role === 'admin';
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [advances, setAdvances] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ amount: '', monthly_emi: '', reason: '' });

  async function loadAdvances() {
    setError('');
    try {
      const q = statusFilter ? `?status=${statusFilter}` : '';
      const res = await apiRequest(`/advances${q}`);
      setAdvances(res.advances || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAdvances();
  }, [statusFilter]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/advances', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(form.amount),
          monthly_emi: Number(form.monthly_emi),
          reason: form.reason,
        }),
      });
      setModalOpen(false);
      setForm({ amount: '', monthly_emi: '', reason: '' });
      setSuccess('Salary advance / loan request submitted for CEO/Admin approval.');
      loadAdvances();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReview(id, decision) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/advances/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Advance request ${decision}.`);
      loadAdvances();
    } catch (err) {
      setError(err.message);
    }
  }

  const activeOutstanding = advances
    .filter((a) => a.status === 'approved')
    .reduce((s, a) => s + Number(a.remaining_balance || 0), 0);
  const pendingCount = advances.filter((a) => a.status === 'pending').length;
  const completedCount = advances.filter((a) => a.status === 'completed').length;

  const badgeClass = (s) => {
    if (s === 'completed') return 'badge-success';
    if (s === 'approved') return 'badge-info';
    if (s === 'pending') return 'badge-warning';
    return 'badge-danger';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top"><span>Active Outstanding Balance</span></div>
          <div className="kpi-value num" style={{ color: 'var(--primary)' }}>
            {formatCurrency(activeOutstanding)}
          </div>
          <div className="kpi-meta">Auto-deducted via monthly payroll EMIs</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Pending Approvals</span></div>
          <div className="kpi-value num">{pendingCount}</div>
          <div className="kpi-meta">Requires CEO / Admin approval</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Repaid / Completed</span></div>
          <div className="kpi-value num">{completedCount}</div>
          <div className="kpi-meta">Fully settled advances</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <h3 className="card-title">
              {isPrivileged ? 'Salary Advances & Loan EMI Schedule' : 'My Salary Advances'}
            </h3>
            <select
              className="select"
              style={{ width: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Active / Approved</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} /> Request Advance / Loan
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {isPrivileged && <th>Employee</th>}
                <th className="text-right">Requested</th>
                <th className="text-right">Monthly EMI</th>
                <th className="text-right">Remaining</th>
                <th>Reason</th>
                <th>Status</th>
                {isAdmin && <th className="text-right">Approval</th>}
              </tr>
            </thead>
            <tbody>
              {advances.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : isPrivileged ? 6 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No salary advance requests found.
                  </td>
                </tr>
              ) : (
                advances.map((a) => (
                  <tr key={a.id}>
                    {isPrivileged && (
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.employee_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.department_name}</div>
                      </td>
                    )}
                    <td className="text-right num" style={{ fontWeight: 600 }}>{formatCurrency(a.amount)}</td>
                    <td className="text-right num">{formatCurrency(a.monthly_emi)}</td>
                    <td className="text-right num" style={{ fontWeight: 700 }}>{formatCurrency(a.remaining_balance)}</td>
                    <td>{a.reason}</td>
                    <td><span className={`badge ${badgeClass(a.status)}`}>{a.status}</span></td>
                    {isAdmin && (
                      <td className="text-right">
                        {a.status === 'pending' && (
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleReview(a.id, 'approved')}
                            >
                              <Check size={13} /> Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleReview(a.id, 'rejected')}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Request Salary Advance / Loan</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Total Advance Amount</label>
                    <input
                      className="input"
                      type="number"
                      min="100"
                      step="50"
                      required
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Monthly EMI Deduction</label>
                    <input
                      className="input"
                      type="number"
                      min="50"
                      step="50"
                      required
                      value={form.monthly_emi}
                      onChange={(e) => setForm({ ...form, monthly_emi: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Reason</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      required
                      placeholder="Purpose of advance or loan..."
                      value={form.reason}
                      onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">Submit Request</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
