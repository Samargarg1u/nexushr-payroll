import { useState, useEffect, useCallback } from 'react';
import { BookOpenCheck, Plus, CheckCircle2, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api.js';

const CATEGORY_LABELS = {
  hr: 'HR Policy',
  leave: 'Leave & Attendance',
  security: 'IT & Security',
  conduct: 'Code of Conduct',
  payroll: 'Payroll & Benefits',
};

export default function PoliciesPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const isAdmin = user.role === 'admin';
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'hr',
    version: '1.0',
    summary: '',
    content: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/policies');
      setPolicies(res.policies || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAcknowledge = async (policy) => {
    setError('');
    setMsg('');
    try {
      await apiRequest(`/policies/${policy.id}/acknowledge`, { method: 'POST' });
      setMsg(`Acknowledged "${policy.title}" (v${policy.version}).`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await apiRequest('/policies', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setCreateOpen(false);
      setForm({ title: '', category: 'hr', version: '1.0', summary: '', content: '' });
      setMsg('Company policy published.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this policy document?')) return;
    setError('');
    try {
      await apiRequest(`/policies/${id}`, { method: 'DELETE' });
      setMsg('Policy removed.');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const ackedByMeCount = policies.filter((p) => p.acknowledged_by_me).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Published Policies</span>
          </div>
          <div className="kpi-value num">{policies.length}</div>
          <div className="kpi-meta">Active company guidelines</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>My Acknowledged</span>
          </div>
          <div className="kpi-value num">
            {ackedByMeCount} / {policies.length}
          </div>
          <div className="kpi-meta">Digital compliance status</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Pending My Sign-Off</span>
          </div>
          <div className="kpi-value num">{policies.length - ackedByMeCount}</div>
          <div className="kpi-meta">Policies awaiting acknowledgment</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpenCheck size={17} color="var(--primary)" /> HR Policy Handbook & Compliance
          </h3>
          {isPrivileged && (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Publish Policy
            </button>
          )}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>Loading policies...</div>
        ) : policies.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>No policies published yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {policies.map((p) => (
              <div
                key={p.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: 16,
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 15.5 }}>{p.title}</span>
                      <span className="badge badge-primary">{CATEGORY_LABELS[p.category] || p.category}</span>
                      <span className="badge badge-neutral">v{p.version}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{p.summary}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isPrivileged && (
                      <span className="badge badge-neutral num">
                        Ack: {p.ack_count} / {p.total_active}
                      </span>
                    )}
                    {p.acknowledged_by_me ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={13} /> Acknowledged
                      </span>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAcknowledge(p)}>
                        <CheckCircle2 size={14} /> Acknowledge & Read
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => handleDelete(p.id)}
                        title="Delete policy"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: 13,
                    lineHeight: 1.55,
                    color: 'var(--text-primary)',
                    background: 'var(--bg-surface)',
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                  }}
                >
                  {p.content}
                </div>
                {isPrivileged && p.acknowledgments?.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    <strong>Acknowledged by:</strong>{' '}
                    {p.acknowledgments.map((a) => `${a.employee_name} (${a.employee_code})`).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Publish Company Policy</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Policy Title *</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., Remote Work & Hybrid Policy"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Category</label>
                    <select
                      className="select"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                    >
                      <option value="hr">HR Policy</option>
                      <option value="leave">Leave & Attendance</option>
                      <option value="security">IT & Security</option>
                      <option value="conduct">Code of Conduct</option>
                      <option value="payroll">Payroll & Benefits</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Version</label>
                    <input
                      className="input"
                      value={form.version}
                      onChange={(e) => setForm({ ...form, version: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Short Summary *</label>
                    <input
                      className="input"
                      required
                      placeholder="One-line policy summary..."
                      value={form.summary}
                      onChange={(e) => setForm({ ...form, summary: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Policy Details *</label>
                    <textarea
                      className="input"
                      rows={4}
                      required
                      placeholder="Write the full policy guidelines..."
                      value={form.content}
                      onChange={(e) => setForm({ ...form, content: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Publishing...' : 'Publish Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
