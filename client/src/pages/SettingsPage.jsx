import React, { useState } from 'react';
import { Upload, RotateCcw, Save, Plus, Trash2 } from 'lucide-react';
import { apiRequest, formatCurrency, getCurrencySymbol } from '../api.js';
import BrandLogo from '../components/BrandLogo.jsx';

const DEFAULT_SLABS = [
  { upto: 30000, rate: 0 },
  { upto: 60000, rate: 0.1 },
  { upto: 100000, rate: 0.2 },
  { upto: null, rate: 0.3 },
];

function parseSlabs(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {
    // ignore
  }
  return DEFAULT_SLABS;
}

export default function SettingsPage({ branding, onBrandingUpdated }) {
  const [form, setForm] = useState({
    app_name: branding?.app_name || 'NexusHR',
    company_legal_name: branding?.company_legal_name || 'NexusHR Systems Inc.',
    tagline: branding?.tagline || 'Workforce, Payroll & Leave Suite',
    logo_data_url: branding?.logo_data_url || null,
    currency_code: branding?.currency_code || 'INR',
    standard_shift_hours: branding?.standard_shift_hours ?? 8.5,
    overtime_multiplier: branding?.overtime_multiplier ?? 1.5,
    support_email: branding?.support_email || 'support@nexushr.io',
    support_phone: branding?.support_phone || '+1-800-555-0199',
    workweek_type: branding?.workweek_type || 'mon_fri',
    pt_threshold: branding?.pt_threshold ?? 2500,
    pt_amount: branding?.pt_amount ?? 25,
  });
  const [taxSlabs, setTaxSlabs] = useState(() => parseSlabs(branding?.tax_slabs_json));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function handleLogoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 1024 * 1024) {
      setError('Please pick an image smaller than 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((f) => ({ ...f, logo_data_url: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest('/settings/branding', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          standard_shift_hours: Number(form.standard_shift_hours),
          overtime_multiplier: Number(form.overtime_multiplier),
          pt_threshold: Number(form.pt_threshold),
          pt_amount: Number(form.pt_amount),
          tax_slabs_json: taxSlabs.map((s) => ({
            upto: s.upto === '' || s.upto === null ? null : Number(s.upto),
            rate: Number(s.rate),
          })),
        }),
      });
      onBrandingUpdated(res.branding);
      setSuccess('Company branding, currency, and tax/payroll rules updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid" style={{ gridTemplateColumns: '1.45fr 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Organization Branding & Payroll Rules</h3>
          </div>
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label">Workspace / App Name</label>
              <input
                className="input"
                required
                value={form.app_name}
                onChange={(e) => setForm({ ...form, app_name: e.target.value })}
                placeholder="e.g., NexusHR"
              />
            </div>

            <div className="form-field">
              <label className="form-label">Legal Company Name (Shown on Payslips)</label>
              <input
                className="input"
                required
                value={form.company_legal_name}
                onChange={(e) => setForm({ ...form, company_legal_name: e.target.value })}
                placeholder="e.g., NexusHR Systems Inc."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Tagline / Subtitle</label>
              <input
                className="input"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="e.g., Workforce, Payroll & Leave Suite"
              />
            </div>

            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <div className="form-field">
                <label className="form-label">Currency</label>
                <select
                  className="select"
                  value={form.currency_code}
                  onChange={(e) => setForm({ ...form, currency_code: e.target.value })}
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Shift Hours / Day</label>
                <input
                  className="input"
                  type="number"
                  min="4"
                  max="14"
                  step="0.5"
                  value={form.standard_shift_hours}
                  onChange={(e) => setForm({ ...form, standard_shift_hours: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Overtime Rate (x)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="3"
                  step="0.1"
                  value={form.overtime_multiplier}
                  onChange={(e) => setForm({ ...form, overtime_multiplier: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">Support Email</label>
                <input
                  className="input"
                  type="email"
                  value={form.support_email}
                  onChange={(e) => setForm({ ...form, support_email: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Support Phone</label>
                <input
                  className="input"
                  value={form.support_phone}
                  onChange={(e) => setForm({ ...form, support_phone: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label className="form-label">Company Workweek Schedule</label>
                <select
                  className="select"
                  value={form.workweek_type}
                  onChange={(e) => setForm({ ...form, workweek_type: e.target.value })}
                >
                  <option value="mon_fri">5-Day Workweek (Mon – Fri · Sat & Sun Off)</option>
                  <option value="mon_sat">6-Day Workweek (Mon – Sat · Sunday Off)</option>
                </select>
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 13.5 }}>Annual Income Tax & PT Slabs</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setTaxSlabs([...taxSlabs, { upto: null, rate: 0.3 }])}
                >
                  <Plus size={13} /> Add Slab
                </button>
              </div>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="form-field">
                  <label className="form-label">PT Monthly Threshold ({getCurrencySymbol()})</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    value={form.pt_threshold}
                    onChange={(e) => setForm({ ...form, pt_threshold: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">PT Monthly Amount ({getCurrencySymbol()})</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    value={form.pt_amount}
                    onChange={(e) => setForm({ ...form, pt_amount: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {taxSlabs.map((slab, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr auto', gap: 8, alignItems: 'center' }}>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      placeholder="Max annual (blank = ∞)"
                      value={slab.upto === null ? '' : slab.upto}
                      onChange={(e) => {
                        const next = [...taxSlabs];
                        next[idx] = { ...next[idx], upto: e.target.value === '' ? null : Number(e.target.value) };
                        setTaxSlabs(next);
                      }}
                    />
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max="0.6"
                      step="0.01"
                      placeholder="Rate (e.g. 0.1)"
                      value={slab.rate}
                      onChange={(e) => {
                        const next = [...taxSlabs];
                        next[idx] = { ...next[idx], rate: Number(e.target.value) };
                        setTaxSlabs(next);
                      }}
                    />
                    {taxSlabs.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => setTaxSlabs(taxSlabs.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Custom Logo (PNG, JPG, SVG — max 1 MB)</label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={14} /> Upload Logo Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    style={{ display: 'none' }}
                  />
                </label>
                {form.logo_data_url && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setForm({ ...form, logo_data_url: null })}
                  >
                    <RotateCcw size={14} /> Reset to Default Logo
                  </button>
                )}
              </div>
            </div>

            <div style={{ marginTop: 6 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={15} />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Live Brand & Currency Preview</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                background: 'var(--bg-sidebar)',
                color: '#fff',
                padding: 18,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <BrandLogo branding={form} size={42} />
              <div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{form.app_name || 'NexusHR'}</div>
                <div style={{ fontSize: 12, color: '#a7f3d0' }}>
                  {form.tagline || 'Workforce, Payroll & Leave Suite'}
                </div>
              </div>
            </div>

            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 16,
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <BrandLogo branding={form} size={38} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    {form.company_legal_name || 'NexusHR Systems Inc.'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Shift: {form.standard_shift_hours}h · OT: {form.overtime_multiplier}x
                  </div>
                </div>
              </div>
              <div className="num" style={{ fontWeight: 700, color: 'var(--primary)', flexShrink: 0 }}>
                {formatCurrency(5000, form.currency_code)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
