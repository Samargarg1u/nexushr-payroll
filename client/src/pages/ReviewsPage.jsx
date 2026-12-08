import { useState, useEffect, useCallback } from 'react';
import { Award, Plus, Star, MessageSquare, X } from 'lucide-react';
import { apiRequest } from '../api';

const STATUS_BADGES = {
  active: 'badge-primary',
  self_submitted: 'badge-warning',
  completed: 'badge-success',
};

export default function ReviewsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [reviews, setReviews] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [periodFilter, setPeriodFilter] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    review_period: '2026-Q4',
    goal_title: '',
    goal_description: '',
  });
  const [saving, setSaving] = useState(false);

  const [selfModal, setSelfModal] = useState(null);
  const [selfForm, setSelfForm] = useState({ self_rating: 4, self_comments: '' });

  const [evalModal, setEvalModal] = useState(null);
  const [evalForm, setEvalForm] = useState({ manager_rating: 4, manager_comments: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = periodFilter ? `?review_period=${encodeURIComponent(periodFilter)}` : '';
      const [revRes, empRes] = await Promise.all([
        apiRequest(`/reviews${qs}`),
        isPrivileged ? apiRequest('/employees?status=active') : Promise.resolve({ employees: [] }),
      ]);
      setReviews(revRes.reviews || []);
      setEmployees(empRes.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [periodFilter, isPrivileged]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: isPrivileged && form.employee_id ? Number(form.employee_id) : undefined,
          review_period: form.review_period,
          goal_title: form.goal_title,
          goal_description: form.goal_description,
        }),
      });
      setCreateOpen(false);
      setForm({ employee_id: '', review_period: '2026-Q4', goal_title: '', goal_description: '' });
      setMsg('Performance goal added.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSelfSubmit = async (e) => {
    e.preventDefault();
    if (!selfModal) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/reviews/${selfModal.id}/self`, {
        method: 'PATCH',
        body: JSON.stringify({
          self_rating: Number(selfForm.self_rating),
          self_comments: selfForm.self_comments,
        }),
      });
      setSelfModal(null);
      setMsg('Self-assessment submitted.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEvalSubmit = async (e) => {
    e.preventDefault();
    if (!evalModal) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/reviews/${evalModal.id}/evaluate`, {
        method: 'PATCH',
        body: JSON.stringify({
          manager_rating: Number(evalForm.manager_rating),
          manager_comments: evalForm.manager_comments,
        }),
      });
      setEvalModal(null);
      setMsg('Appraisal evaluation completed.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const ratedReviews = reviews.filter((r) => r.manager_rating != null);
  const avgRating =
    ratedReviews.length > 0
      ? (ratedReviews.reduce((acc, r) => acc + Number(r.manager_rating), 0) / ratedReviews.length).toFixed(1)
      : '—';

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

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Active Goals / OKRs</span>
          </div>
          <div className="kpi-value num">{reviews.length}</div>
          <div className="kpi-meta">Tracked appraisal objectives</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Self-Assessments Submitted</span>
          </div>
          <div className="kpi-value num">{reviews.filter((r) => r.self_rating != null).length}</div>
          <div className="kpi-meta">Ready for HR review</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Avg. Manager Rating</span>
          </div>
          <div className="kpi-value num">{avgRating} {avgRating !== '—' ? '/ 5' : ''}</div>
          <div className="kpi-meta">Completed appraisals</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Award size={17} color="var(--primary)" /> Performance Goals & Appraisals
          </h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="input"
              style={{ width: 175 }}
              placeholder="Period (e.g. 2026-Q4)"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
            />
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> New Goal
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Period</th>
                <th>Goal & Objective</th>
                <th>Self Rating</th>
                <th>Manager Rating</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    Loading performance reviews...
                  </td>
                </tr>
              ) : reviews.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No goals or appraisals created yet.
                  </td>
                </tr>
              ) : (
                reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{rev.employee_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rev.employee_code}</div>
                    </td>
                    <td className="num">{rev.review_period}</td>
                    <td style={{ maxWidth: 320 }}>
                      <div style={{ fontWeight: 600 }}>{rev.goal_title}</div>
                      {rev.goal_description && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rev.goal_description}</div>
                      )}
                      {rev.self_comments && (
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                          <strong>Self:</strong> {rev.self_comments}
                        </div>
                      )}
                      {rev.manager_comments && (
                        <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 2 }}>
                          <strong>Review ({rev.reviewer_name || 'HR'}):</strong> {rev.manager_comments}
                        </div>
                      )}
                    </td>
                    <td className="num">{rev.self_rating ? `${rev.self_rating} / 5` : '—'}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {rev.manager_rating ? `${rev.manager_rating} / 5` : '—'}
                    </td>
                    <td>
                      <span className={`badge ${STATUS_BADGES[rev.status] || 'badge-neutral'}`} style={{ textTransform: 'capitalize' }}>
                        {rev.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {(rev.employee_id === user.id || user.role === 'admin') && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setSelfModal(rev);
                              setSelfForm({
                                self_rating: rev.self_rating || 4,
                                self_comments: rev.self_comments || '',
                              });
                            }}
                          >
                            <MessageSquare size={13} /> Self Review
                          </button>
                        )}
                        {isPrivileged && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setEvalModal(rev);
                              setEvalForm({
                                manager_rating: rev.manager_rating || rev.self_rating || 4,
                                manager_comments: rev.manager_comments || '',
                              });
                            }}
                          >
                            <Star size={13} /> Evaluate
                          </button>
                        )}
                      </div>
                    </td>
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
              <h3 className="modal-title">Create Performance Goal / OKR</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateGoal}>
              <div className="modal-body">
                <div className="form-grid">
                  {isPrivileged && (
                    <div className="form-field full">
                      <label className="form-label">Employee (defaults to self if blank)</label>
                      <select
                        className="select"
                        value={form.employee_id}
                        onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                      >
                        <option value="">Myself ({user.first_name} {user.last_name})</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.employee_code} — {emp.first_name} {emp.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-field full">
                    <label className="form-label">Review Cycle / Period *</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., 2026-Q4"
                      value={form.review_period}
                      onChange={(e) => setForm({ ...form, review_period: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Goal Title *</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., Reduce API p95 latency by 30%"
                      value={form.goal_title}
                      onChange={(e) => setForm({ ...form, goal_title: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Key Results / Description</label>
                    <textarea
                      className="input"
                      rows={3}
                      placeholder="Success criteria and deliverables..."
                      value={form.goal_description}
                      onChange={(e) => setForm({ ...form, goal_description: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selfModal && (
        <div className="modal-backdrop" onClick={() => setSelfModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Self-Assessment — {selfModal.goal_title}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelfModal(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSelfSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Self Rating (1 = Needs Improvement, 5 = Exceptional)</label>
                    <select
                      className="select"
                      value={selfForm.self_rating}
                      onChange={(e) => setSelfForm({ ...selfForm, self_rating: Number(e.target.value) })}
                    >
                      <option value={5}>5 — Exceptional</option>
                      <option value={4}>4 — Exceeds Expectations</option>
                      <option value={3}>3 — Meets Expectations</option>
                      <option value={2}>2 — Needs Improvement</option>
                      <option value={1}>1 — Unsatisfactory</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Achievements & Self Comments</label>
                    <textarea
                      className="input"
                      rows={3}
                      required
                      placeholder="Summarize progress and outcomes..."
                      value={selfForm.self_comments}
                      onChange={(e) => setSelfForm({ ...selfForm, self_comments: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSelfModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Submitting...' : 'Submit Self Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {evalModal && (
        <div className="modal-backdrop" onClick={() => setEvalModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">HR / Manager Evaluation — {evalModal.employee_name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEvalModal(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleEvalSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{evalModal.goal_title}</div>
                    {evalModal.self_rating && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                        Employee self-rating: {evalModal.self_rating}/5 — {evalModal.self_comments}
                      </div>
                    )}
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Manager / HR Final Rating (1–5)</label>
                    <select
                      className="select"
                      value={evalForm.manager_rating}
                      onChange={(e) => setEvalForm({ ...evalForm, manager_rating: Number(e.target.value) })}
                    >
                      <option value={5}>5 — Exceptional</option>
                      <option value={4}>4 — Exceeds Expectations</option>
                      <option value={3}>3 — Meets Expectations</option>
                      <option value={2}>2 — Needs Improvement</option>
                      <option value={1}>1 — Unsatisfactory</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Manager Feedback & Appraisal Remarks</label>
                    <textarea
                      className="input"
                      rows={3}
                      required
                      placeholder="Final evaluation feedback..."
                      value={evalForm.manager_comments}
                      onChange={(e) => setEvalForm({ ...evalForm, manager_comments: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEvalModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Complete Appraisal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
