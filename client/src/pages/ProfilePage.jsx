import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiRequest, formatCurrency } from '../api.js';

export default function ProfilePage({ user, onUserUpdated }) {
  const [balances, setBalances] = useState([]);
  const [form, setForm] = useState({
    phone: user.phone || '',
    bank_account_last4: user.bank_account_last4 || '',
    tax_id: user.tax_id || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    apiRequest('/auth/me')
      .then((res) => {
        setBalances(res.balances || []);
        if (res.user) {
          setForm({
            phone: res.user.phone || '',
            bank_account_last4: res.user.bank_account_last4 || '',
            tax_id: res.user.tax_id || '',
          });
        }
      })
      .catch(() => {});
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUserUpdated(res.user);
      setSuccess('Personal & banking details updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const fixedGross =
    Number(user.base_salary || 0) +
    Number(user.hra || 0) +
    Number(user.transport_allowance || 0) +
    Number(user.special_allowance || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Employment Profile</h3>
            <span className="badge badge-primary">{user.employee_code}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
            <div><strong>Full Name:</strong> {user.first_name} {user.last_name}</div>
            <div><strong>Work Email:</strong> {user.email}</div>
            <div><strong>Role:</strong> <span style={{ textTransform: 'capitalize' }}>{user.role}</span></div>
            <div><strong>Department:</strong> {user.department_name || '—'}</div>
            <div><strong>Designation:</strong> {user.designation}</div>
            <div><strong>Join Date:</strong> <span className="num">{user.join_date}</span></div>
          </div>

          <form onSubmit={handleSave} style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Editable Contact & Payout Info</div>
            <div className="form-field">
              <label className="form-label">Phone Number</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+1-555-0100"
              />
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">Bank Account Last 4</label>
                <input
                  className="input"
                  maxLength={4}
                  value={form.bank_account_last4}
                  onChange={(e) => setForm({ ...form, bank_account_last4: e.target.value })}
                  placeholder="4821"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Tax ID</label>
                <input
                  className="input"
                  value={form.tax_id}
                  onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                  placeholder="TX-00000"
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Monthly Compensation Structure</h3>
              <span className="badge badge-success num">{formatCurrency(fixedGross)} / mo</span>
            </div>
            <table>
              <tbody>
                <tr><td>Basic Salary</td><td className="text-right num">{formatCurrency(user.base_salary)}</td></tr>
                <tr><td>Housing Allowance (HRA)</td><td className="text-right num">{formatCurrency(user.hra)}</td></tr>
                <tr><td>Transport Allowance</td><td className="text-right num">{formatCurrency(user.transport_allowance)}</td></tr>
                <tr><td>Special Allowance</td><td className="text-right num">{formatCurrency(user.special_allowance)}</td></tr>
                <tr><td>PF Contribution Rate</td><td className="text-right num">{Math.round(Number(user.pf_rate ?? 0.12) * 100)}%</td></tr>
                <tr><td>Health Insurance Deduction</td><td className="text-right num">{formatCurrency(user.health_insurance)}</td></tr>
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">2026 Leave Entitlements</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {balances.map((b) => (
                <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                  <span style={{ fontWeight: 600 }}>{b.name}</span>
                  <span className="num" style={{ color: 'var(--text-secondary)' }}>
                    {b.allocated > 0 ? `${b.available} available / ${b.allocated}` : `${b.used} used`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
