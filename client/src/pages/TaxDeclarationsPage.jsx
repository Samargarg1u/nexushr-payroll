import { useState, useEffect, useCallback } from 'react';
import { Calculator, Check, X, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { apiRequest, formatCurrency, getCurrencySymbol } from '../api.js';

const STATUS_BADGES = {
  pending: 'badge-warning',
  verified: 'badge-success',
  rejected: 'badge-danger',
};

export default function TaxDeclarationsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [declarations, setDeclarations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    tax_year: 2026,
    regime: 'old',
    sec_80c: 0,
    sec_80d: 0,
    hra_exemption: 0,
    other_exemptions: 0,
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/tax-declarations');
      const rows = res.declarations || [];
      setDeclarations(rows);
      const mine = rows.find((d) => d.employee_id === user.id && d.tax_year === Number(form.tax_year));
      if (mine) {
        setForm({
          tax_year: mine.tax_year,
          regime: mine.regime,
          sec_80c: mine.sec_80c,
          sec_80d: mine.sec_80d,
          hra_exemption: mine.hra_exemption,
          other_exemptions: mine.other_exemptions,
          notes: mine.notes || '',
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user.id, form.tax_year]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await apiRequest('/tax-declarations', {
        method: 'POST',
        body: JSON.stringify({
          tax_year: Number(form.tax_year),
          regime: form.regime,
          sec_80c: form.regime === 'old' ? Number(form.sec_80c || 0) : 0,
          sec_80d: form.regime === 'old' ? Number(form.sec_80d || 0) : 0,
          hra_exemption: form.regime === 'old' ? Number(form.hra_exemption || 0) : 0,
          other_exemptions: form.regime === 'old' ? Number(form.other_exemptions || 0) : 0,
          notes: form.notes,
        }),
      });
      setMsg('Tax regime & investment declaration saved for HR verification.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (id, decision) => {
    setError('');
    setMsg('');
    try {
      await apiRequest(`/tax-declarations/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setMsg(`Declaration marked as ${decision}. Verified Old-Regime exemptions apply on the next payroll draft.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const totalDeclared =
    form.regime === 'old'
      ? Number(form.sec_80c || 0) +
        Number(form.sec_80d || 0) +
        Number(form.hra_exemption || 0) +
        Number(form.other_exemptions || 0)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Selected Tax Regime</span>
          </div>
          <div className="kpi-value" style={{ textTransform: 'capitalize' }}>
            {form.regime} Regime
          </div>
          <div className="kpi-meta">Tax Year {form.tax_year}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Annual Declared Exemptions</span>
          </div>
          <div className="kpi-value num">{formatCurrency(totalDeclared)}</div>
          <div className="kpi-meta">{form.regime === 'old' ? 'Deducted from taxable income when verified' : 'Not applicable under New Regime'}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Pending Verifications</span>
          </div>
          <div className="kpi-value num">{declarations.filter((d) => d.status === 'pending').length}</div>
          <div className="kpi-meta">Awaiting HR/Admin review</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={17} color="var(--primary)" /> My Tax Regime & Investment Declaration (Form 12BB)
          </h3>
        </div>
        <form onSubmit={handleSubmit} className="form-grid">
          <div className="form-field">
            <label className="form-label">Tax / Financial Year</label>
            <input
              className="input"
              type="number"
              min="2024"
              max="2035"
              value={form.tax_year}
              onChange={(e) => setForm({ ...form, tax_year: Number(e.target.value) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Preferred Tax Regime</label>
            <select
              className="select"
              value={form.regime}
              onChange={(e) => setForm({ ...form, regime: e.target.value })}
            >
              <option value="old">Old Regime (Claim 80C / 80D / HRA exemptions)</option>
              <option value="new">New Regime (Standard slabs, no 80C/HRA)</option>
            </select>
          </div>

          {form.regime === 'old' && (
            <>
              <div className="form-field">
                <label className="form-label">Section 80C — PPF / ELSS / LIC ({getCurrencySymbol()})</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="500"
                  value={form.sec_80c}
                  onChange={(e) => setForm({ ...form, sec_80c: Number(e.target.value) })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Section 80D — Medical Insurance ({getCurrencySymbol()})</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="500"
                  value={form.sec_80d}
                  onChange={(e) => setForm({ ...form, sec_80d: Number(e.target.value) })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Annual HRA Exemption ({getCurrencySymbol()})</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="500"
                  value={form.hra_exemption}
                  onChange={(e) => setForm({ ...form, hra_exemption: Number(e.target.value) })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Other Exemptions (NPS 80CCD / LTA) ({getCurrencySymbol()})</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="500"
                  value={form.other_exemptions}
                  onChange={(e) => setForm({ ...form, other_exemptions: Number(e.target.value) })}
                />
              </div>
            </>
          )}

          <div className="form-field full">
            <label className="form-label">Proof Reference / Notes</label>
            <input
              className="input"
              placeholder="e.g., PPF receipt + rent agreement uploaded in Document Vault"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <ShieldCheck size={15} /> {saving ? 'Saving...' : 'Submit Tax Declaration'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={17} color="var(--primary)" /> {isPrivileged ? 'Employee Tax Declarations' : 'My Submitted Declarations'}
          </h3>
        </div>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>Loading declarations...</div>
        ) : declarations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>No tax declarations submitted yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {isPrivileged && <th>Employee</th>}
                  <th>Year</th>
                  <th>Regime</th>
                  <th className="text-right">80C</th>
                  <th className="text-right">80D</th>
                  <th className="text-right">HRA</th>
                  <th className="text-right">Total Exemption</th>
                  <th>Status</th>
                  {isPrivileged && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {declarations.map((d) => {
                  const total =
                    d.regime === 'old'
                      ? Number(d.sec_80c) + Number(d.sec_80d) + Number(d.hra_exemption) + Number(d.other_exemptions)
                      : 0;
                  return (
                    <tr key={d.id}>
                      {isPrivileged && (
                        <td>
                          <div style={{ fontWeight: 600 }}>{d.employee_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.employee_code}</div>
                        </td>
                      )}
                      <td className="num">{d.tax_year}</td>
                      <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{d.regime}</td>
                      <td className="text-right num">{formatCurrency(d.sec_80c)}</td>
                      <td className="text-right num">{formatCurrency(d.sec_80d)}</td>
                      <td className="text-right num">{formatCurrency(d.hra_exemption)}</td>
                      <td className="text-right num" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                        {formatCurrency(total)}
                      </td>
                      <td>
                        <span className={`badge ${STATUS_BADGES[d.status] || 'badge-neutral'}`}>{d.status}</span>
                      </td>
                      {isPrivileged && (
                        <td className="text-right">
                          {d.status === 'pending' ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => handleReview(d.id, 'verified')}
                                title="Verify declaration"
                              >
                                <Check size={13} /> Verify
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleReview(d.id, 'rejected')}
                                title="Reject declaration"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {d.reviewer_name ? `By ${d.reviewer_name}` : 'Reviewed'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
