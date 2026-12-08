import React, { useEffect, useState } from 'react';
import { Play, Lock, CheckCircle2, Eye, SlidersHorizontal, FileText, Download, X } from 'lucide-react';
import { apiRequest, formatCurrency, formatMonthYear, downloadCsv, getCurrencySymbol } from '../api.js';
import PayslipModal from '../components/PayslipModal.jsx';

export default function PayrollPage({ user, branding }) {
  const isAdmin = user?.role === 'admin';
  const now = new Date();
  const [genYear, setGenYear] = useState(now.getFullYear());
  const [genMonth, setGenMonth] = useState(now.getMonth() + 1);
  const [runs, setRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [runItems, setRunItems] = useState([]);
  const [previewData, setPreviewData] = useState(null);
  const [selectedPayslip, setSelectedPayslip] = useState(null);

  const [adjustItem, setAdjustItem] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ bonus: 0, other_deductions: 0, adjustment_notes: '' });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadRuns(selectRunId = null) {
    try {
      const res = await apiRequest('/payroll/runs');
      const list = res.runs || [];
      setRuns(list);
      const targetId = selectRunId || selectedRun?.id || list[0]?.id;
      if (targetId) {
        const detail = await apiRequest(`/payroll/runs/${targetId}`);
        setSelectedRun(detail.run);
        setRunItems(detail.items || []);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  async function handlePreview() {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await apiRequest('/payroll/runs/preview', {
        method: 'POST',
        body: JSON.stringify({ year: genYear, month: genMonth }),
      });
      setPreviewData(res.preview);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateDraft() {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await apiRequest('/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({
          year: genYear,
          month: genMonth,
          notes: `${formatMonthYear(genYear, genMonth)} payroll draft`,
        }),
      });
      setPreviewData(null);
      setSelectedRun(res.run);
      setRunItems(res.items || []);
      setSuccess(`Draft payroll generated for ${formatMonthYear(genYear, genMonth)}.`);
      loadRuns(res.run.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectRun(id) {
    setPreviewData(null);
    setError('');
    try {
      const detail = await apiRequest(`/payroll/runs/${id}`);
      setSelectedRun(detail.run);
      setRunItems(detail.items || []);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveAdjustment(e) {
    e.preventDefault();
    if (!adjustItem) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/payroll/items/${adjustItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify(adjustForm),
      });
      setAdjustItem(null);
      setSuccess('Payroll item adjusted and run totals recalculated.');
      loadRuns(selectedRun.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleFinalize(id) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/payroll/runs/${id}/finalize`, { method: 'POST' });
      setSuccess('Payroll run finalized. Payslips are now visible to employees.');
      loadRuns(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMarkPaid(id) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/payroll/runs/${id}/mark-paid`, { method: 'POST' });
      setSuccess('Payroll run marked as paid.');
      loadRuns(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function openPayslip(itemId) {
    try {
      const res = await apiRequest(`/payroll/items/${itemId}/payslip`);
      setSelectedPayslip(res.payslip);
    } catch (err) {
      setError(err.message);
    }
  }

  const runBadge = (s) =>
    s === 'paid' ? 'badge-success' : s === 'finalized' ? 'badge-info' : 'badge-warning';

  const displayItems = previewData ? previewData.items : runItems;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {/* Generator Bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
        <div>
          <h3 className="card-title">Run Monthly Payroll</h3>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Calculates salary, overtime (1.5x), LOP deductions, PF, TDS, PT & insurance from attendance and approved leaves.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select className="select" style={{ width: 140 }} value={genMonth} onChange={(e) => setGenMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 96 }} value={genYear} onChange={(e) => setGenYear(Number(e.target.value))}>
            <option value={2026}>2026</option>
            <option value={2025}>2025</option>
          </select>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={handlePreview}>
            <Eye size={15} /> Preview
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={handleGenerateDraft}>
            <Play size={15} /> Generate Draft Run
          </button>
        </div>
      </div>

      {/* Runs History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Payroll Runs</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Working Days</th>
                <th className="text-right">Staff</th>
                <th className="text-right">Gross</th>
                <th className="text-right">Deductions</th>
                <th className="text-right">Net Payable</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr
                  key={r.id}
                  style={{
                    background: !previewData && selectedRun?.id === r.id ? 'var(--primary-soft)' : undefined,
                    cursor: 'pointer',
                  }}
                  onClick={() => handleSelectRun(r.id)}
                >
                  <td style={{ fontWeight: 700 }}>{formatMonthYear(r.year, r.month)}</td>
                  <td className="num">{r.working_days}</td>
                  <td className="text-right num">{r.employee_count}</td>
                  <td className="text-right num">{formatCurrency(r.total_gross)}</td>
                  <td className="text-right num">{formatCurrency(r.total_deductions)}</td>
                  <td className="text-right num" style={{ fontWeight: 700 }}>{formatCurrency(r.total_net)}</td>
                  <td><span className={`badge ${runBadge(r.status)}`}>{r.status}</span></td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      {r.status === 'draft' && isAdmin && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleFinalize(r.id)}>
                          <Lock size={13} /> Finalize
                        </button>
                      )}
                      {r.status === 'draft' && !isAdmin && (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Awaiting Admin approval</span>
                      )}
                      {r.status === 'finalized' && isAdmin && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => handleMarkPaid(r.id)}>
                          <CheckCircle2 size={13} /> Mark Paid
                        </button>
                      )}
                      {r.status === 'finalized' && !isAdmin && (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Awaiting Admin payout</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Run or Preview Detail */}
      {(previewData || selectedRun) && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                {previewData
                  ? `Preview: ${formatMonthYear(previewData.year, previewData.month)} (Unsaved)`
                  : `Payroll Breakdown: ${formatMonthYear(selectedRun.year, selectedRun.month)}`}
              </h3>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {previewData
                  ? `${previewData.employee_count} employees · ${previewData.working_days} working days · Net ${formatCurrency(previewData.total_net)}`
                  : `Status: ${selectedRun.status.toUpperCase()} · ${selectedRun.employee_count} employees · Net ${formatCurrency(selectedRun.total_net)}`}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const pYr = previewData ? previewData.year : selectedRun.year;
                  const pMo = previewData ? previewData.month : selectedRun.month;
                  downloadCsv(
                    `payroll-${pYr}-${String(pMo).padStart(2, '0')}.csv`,
                    ['Code', 'Employee', 'Department', 'Working Days', 'Present', 'Paid Leave', 'LOP Days', 'Base', 'HRA', 'Transport', 'Special', 'OT Pay', 'Bonus', 'Reimbursements', 'Gross', 'LOP Ded', 'PF', 'Tax', 'PT', 'Insurance', 'Advance EMI', 'Other Ded', 'Total Ded', 'Net Pay'],
                    displayItems.map((it) => [
                      it.employee_code, it.employee_name, it.department_name || '',
                      it.working_days, it.present_days, it.paid_leave_days, it.lop_days,
                      it.base_salary, it.hra, it.transport_allowance, it.special_allowance,
                      it.overtime_pay, it.bonus, it.reimbursement_pay || 0, it.gross_salary,
                      it.lop_deduction, it.pf_deduction, it.tax_deduction, it.professional_tax,
                      it.insurance_deduction, it.advance_deduction || 0, it.other_deductions || 0, it.total_deductions, it.net_pay,
                    ])
                  );
                }}
              >
                <Download size={14} /> Export CSV
              </button>
              {previewData && (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateDraft}>
                  Save as Draft Run
                </button>
              )}
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="text-right">Present / Leave / LOP</th>
                  <th className="text-right">OT Pay</th>
                  <th className="text-right">Bonus</th>
                  <th className="text-right">Reimb.</th>
                  <th className="text-right">Gross</th>
                  <th className="text-right">LOP Ded.</th>
                  <th className="text-right">PF + Tax + Ins.</th>
                  <th className="text-right">Net Pay</th>
                  {!previewData && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {displayItems.map((it) => {
                  const statutory =
                    Number(it.pf_deduction) +
                    Number(it.tax_deduction) +
                    Number(it.professional_tax) +
                    Number(it.insurance_deduction) +
                    Number(it.advance_deduction || 0) +
                    Number(it.other_deductions || 0);
                  return (
                    <tr key={it.id || it.employee_id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{it.employee_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {it.employee_code} · {it.department_name}
                        </div>
                      </td>
                      <td className="text-right num">
                        {it.present_days} / {it.paid_leave_days} /{' '}
                        <span style={{ color: it.lop_days > 0 ? 'var(--danger)' : 'inherit', fontWeight: it.lop_days > 0 ? 700 : 400 }}>
                          {it.lop_days}
                        </span>
                      </td>
                      <td className="text-right num">{formatCurrency(it.overtime_pay)}</td>
                      <td className="text-right num">{formatCurrency(it.bonus)}</td>
                      <td className="text-right num">{formatCurrency(it.reimbursement_pay || 0)}</td>
                      <td className="text-right num">{formatCurrency(it.gross_salary)}</td>
                      <td className="text-right num" style={{ color: it.lop_deduction > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                        {formatCurrency(it.lop_deduction)}
                      </td>
                      <td className="text-right num">{formatCurrency(statutory)}</td>
                      <td className="text-right num" style={{ fontWeight: 700 }}>{formatCurrency(it.net_pay)}</td>
                      {!previewData && (
                        <td className="text-right">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {selectedRun.status === 'draft' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                title="Adjust Bonus / Deductions"
                                onClick={() => {
                                  setAdjustItem(it);
                                  setAdjustForm({
                                    bonus: it.bonus,
                                    other_deductions: it.other_deductions,
                                    adjustment_notes: it.adjustment_notes || '',
                                  });
                                }}
                              >
                                <SlidersHorizontal size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="View Payslip"
                              onClick={() => openPayslip(it.id)}
                            >
                              <FileText size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Adjustment Modal */}
      {adjustItem && (
        <div className="modal-backdrop" onClick={() => setAdjustItem(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Adjust Pay — {adjustItem.employee_name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdjustItem(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveAdjustment}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Bonus / Incentive ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="25"
                      value={adjustForm.bonus}
                      onChange={(e) => setAdjustForm({ ...adjustForm, bonus: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Other Deductions ({getCurrencySymbol()})</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="10"
                      value={adjustForm.other_deductions}
                      onChange={(e) => setAdjustForm({ ...adjustForm, other_deductions: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Adjustment Notes</label>
                    <input
                      className="input"
                      value={adjustForm.adjustment_notes}
                      onChange={(e) => setAdjustForm({ ...adjustForm, adjustment_notes: e.target.value })}
                      placeholder="e.g., Spot bonus or equipment reimbursement recovery"
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAdjustItem(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Recalculate & Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PayslipModal payslip={selectedPayslip} branding={branding} onClose={() => setSelectedPayslip(null)} />
    </div>
  );
}
