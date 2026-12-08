import React, { useEffect, useState } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { apiRequest, formatCurrency } from '../api.js';

export default function ReimbursementsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [claims, setClaims] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    category: 'travel',
    expense_date: new Date().toISOString().slice(0, 10),
    amount: '',
    description: '',
  });

  const [reviewClaim, setReviewClaim] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');

  async function loadClaims() {
    setError('');
    try {
      const q = statusFilter ? `?status=${statusFilter}` : '';
      const res = await apiRequest(`/reimbursements${q}`);
      setClaims(res.claims || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadClaims();
  }, [statusFilter]);

  async function handleSubmitClaim(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/reimbursements', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      setModalOpen(false);
      setForm({
        category: 'travel',
        expense_date: new Date().toISOString().slice(0, 10),
        amount: '',
        description: '',
      });
      setSuccess('Reimbursement claim submitted for review.');
      loadClaims();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDecision(decision) {
    if (!reviewClaim) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/reimbursements/${reviewClaim.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, review_notes: reviewNotes }),
      });
      setReviewClaim(null);
      setReviewNotes('');
      setSuccess(`Reimbursement claim ${decision}. Approved claims are included in the next payroll run.`);
      loadClaims();
    } catch (err) {
      setError(err.message);
    }
  }

  const pendingTotal = claims
    .filter((c) => c.status === 'pending')
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const approvedTotal = claims
    .filter((c) => c.status === 'approved')
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const paidTotal = claims
    .filter((c) => c.status === 'paid')
    .reduce((s, c) => s + Number(c.amount || 0), 0);

  const statusBadge = (s) => {
    if (s === 'paid') return 'badge-success';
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
          <div className="kpi-top"><span>Pending Claims</span></div>
          <div className="kpi-value num">{formatCurrency(pendingTotal)}</div>
          <div className="kpi-meta">{claims.filter((c) => c.status === 'pending').length} awaiting review</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Approved (Queued for Payroll)</span></div>
          <div className="kpi-value num" style={{ color: 'var(--primary)' }}>{formatCurrency(approvedTotal)}</div>
          <div className="kpi-meta">Automatically added on next payroll run</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Total Reimbursed</span></div>
          <div className="kpi-value num">{formatCurrency(paidTotal)}</div>
          <div className="kpi-meta">Disbursed via completed payroll runs</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <h3 className="card-title">
              {isPrivileged ? 'Expense & Reimbursement Claims' : 'My Expense Claims'}
            </h3>
            <select
              className="select"
              style={{ width: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="paid">Paid</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} /> Submit Claim
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {isPrivileged && <th>Employee</th>}
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th className="text-right">Amount</th>
                <th>Status</th>
                {isPrivileged && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {claims.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No reimbursement claims found.
                  </td>
                </tr>
              ) : (
                claims.map((c) => {
                  const canReview =
                    isPrivileged &&
                    c.status === 'pending' &&
                    (c.employee_id !== user.id || user.role === 'admin');
                  return (
                    <tr key={c.id}>
                      {isPrivileged && (
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.employee_name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{c.department_name}</div>
                        </td>
                      )}
                      <td className="num">{c.expense_date}</td>
                      <td><span className="badge badge-neutral">{c.category}</span></td>
                      <td>
                        <div>{c.description}</div>
                        {c.review_notes && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Note: {c.review_notes}</div>
                        )}
                      </td>
                      <td className="text-right num" style={{ fontWeight: 700 }}>{formatCurrency(c.amount)}</td>
                      <td><span className={`badge ${statusBadge(c.status)}`}>{c.status}</span></td>
                      {isPrivileged && (
                        <td className="text-right">
                          {canReview && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setReviewClaim(c);
                                setReviewNotes('');
                              }}
                            >
                              Review
                            </button>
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
      </div>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Submit Expense Reimbursement</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitClaim}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Category</label>
                    <select
                      className="select"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    >
                      <option value="travel">Travel</option>
                      <option value="medical">Medical</option>
                      <option value="equipment">Equipment / WFH</option>
                      <option value="meal">Client / Team Meal</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Expense Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={form.expense_date}
                      onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Amount</label>
                    <input
                      className="input"
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      placeholder="e.g., 125.00"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Description</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      required
                      placeholder="Describe the expense and receipt reference..."
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">Submit Claim</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reviewClaim && (
        <div className="modal-backdrop" onClick={() => setReviewClaim(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Review Expense Claim</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReviewClaim(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, fontSize: 13.5 }}>
                <div><strong>Employee:</strong> {reviewClaim.employee_name}</div>
                <div><strong>Category:</strong> {reviewClaim.category} · {reviewClaim.expense_date}</div>
                <div><strong>Amount:</strong> {formatCurrency(reviewClaim.amount)}</div>
                <div><strong>Description:</strong> {reviewClaim.description}</div>
              </div>
              <div className="form-field">
                <label className="form-label">Review Notes (optional)</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-danger" onClick={() => handleDecision('rejected')}>
                <X size={14} /> Reject
              </button>
              <button type="button" className="btn btn-success" onClick={() => handleDecision('approved')}>
                <Check size={14} /> Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
