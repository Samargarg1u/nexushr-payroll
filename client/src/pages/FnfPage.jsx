import { useState, useEffect, useCallback } from 'react';
import { FileCheck2, Calculator, CheckCircle, Printer, X } from 'lucide-react';
import { apiRequest, formatCurrency, getCurrencySymbol } from '../api';
import BrandLogo from '../components/BrandLogo';

export default function FnfPage({ user, branding }) {
  const isAdmin = user.role === 'admin';
  const [settlements, setSettlements] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState({
    employee_id: '',
    last_working_date: new Date().toISOString().slice(0, 10),
    other_adjustments: 0,
    notes: '',
  });
  const [calculating, setCalculating] = useState(false);
  const [printSettlement, setPrintSettlement] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fnfRes, empRes] = await Promise.all([
        apiRequest('/fnf'),
        apiRequest('/employees?status=active'),
      ]);
      setSettlements(fnfRes.settlements || []);
      setEmployees((empRes.employees || []).filter((e) => !(e.employee_code === 'EMP-001' && e.role === 'admin')));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCalculate = async (e) => {
    e.preventDefault();
    if (!form.employee_id || !form.last_working_date) return;
    setCalculating(true);
    setError('');
    setMsg('');
    try {
      await apiRequest('/fnf/calculate', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(form.employee_id),
          last_working_date: form.last_working_date,
          other_adjustments: Number(form.other_adjustments || 0),
          notes: form.notes,
        }),
      });
      setMsg('Full & Final settlement draft computed.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setCalculating(false);
    }
  };

  const handleFinalize = async (settlement) => {
    if (
      !window.confirm(
        `Finalize F&F for ${settlement.employee_name}? This will mark the employee as terminated and settle pending advances and approved reimbursements.`
      )
    ) {
      return;
    }
    setError('');
    setMsg('');
    try {
      await apiRequest(`/fnf/${settlement.id}/finalize`, { method: 'POST' });
      setMsg(`F&F settlement finalized for ${settlement.employee_name}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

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

      <div className="card no-print">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={17} color="var(--primary)" /> Calculate Exit Full & Final (F&F) Settlement
          </h3>
        </div>
        <form onSubmit={handleCalculate} className="form-grid">
          <div className="form-field">
            <label className="form-label">Exiting Employee *</label>
            <select
              className="select"
              required
              value={form.employee_id}
              onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
            >
              <option value="">Select Employee...</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employee_code} — {emp.first_name} {emp.last_name} ({emp.designation})
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Last Working Date *</label>
            <input
              className="input"
              type="date"
              required
              value={form.last_working_date}
              onChange={(e) => setForm({ ...form, last_working_date: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Notice / Asset / Gratuity Adjustment ({getCurrencySymbol()})</label>
            <input
              className="input"
              type="number"
              step="10"
              value={form.other_adjustments}
              onChange={(e) => setForm({ ...form, other_adjustments: Number(e.target.value) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Settlement Notes</label>
            <input
              className="input"
              placeholder="e.g., Notice buyout or asset clearance deduction"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={calculating}>
              <Calculator size={15} /> {calculating ? 'Calculating...' : 'Compute F&F Draft'}
            </button>
          </div>
        </form>
      </div>

      <div className="card no-print">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileCheck2 size={17} color="var(--primary)" /> F&F Settlement Ledger
          </h3>
        </div>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
            Loading settlements...
          </div>
        ) : settlements.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
            No F&F settlements calculated yet.
          </div>
        ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>LWD</th>
                <th className="text-right">Prorated</th>
                <th className="text-right">Encashment</th>
                <th className="text-right">Reimb.</th>
                <th className="text-right">Adv. Recovery</th>
                <th className="text-right">Other Adj.</th>
                <th className="text-right">Net Payable</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {settlements.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.employee_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {s.employee_code} {s.department_name ? `• ${s.department_name}` : ''}
                      </div>
                    </td>
                    <td className="num">{s.last_working_date}</td>
                    <td className="text-right num">{formatCurrency(s.prorated_salary)}</td>
                    <td className="text-right num">
                      {formatCurrency(s.leave_encashment_amount)} ({s.leave_encashment_days}d)
                    </td>
                    <td className="text-right num">{formatCurrency(s.pending_reimbursements)}</td>
                    <td className="text-right num" style={{ color: 'var(--danger)' }}>
                      -{formatCurrency(s.advance_recovery)}
                    </td>
                    <td className="text-right num">{formatCurrency(s.other_adjustments)}</td>
                    <td className="text-right num" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                      {formatCurrency(s.net_settlement)}
                    </td>
                    <td>
                      <span className={`badge ${s.status === 'finalized' ? 'badge-success' : 'badge-warning'}`} style={{ textTransform: 'capitalize' }}>
                        {s.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPrintSettlement(s)}>
                          <Printer size={13} /> Statement
                        </button>
                        {isAdmin && s.status === 'draft' && (
                          <button type="button" className="btn btn-success btn-sm" onClick={() => handleFinalize(s)}>
                            <CheckCircle size={13} /> Finalize
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {printSettlement && (
        <div className="modal-backdrop" onClick={() => setPrintSettlement(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 className="modal-title">Full & Final Settlement Statement — {printSettlement.employee_name}</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                  <Printer size={14} /> Print Statement
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPrintSettlement(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="modal-body payslip-print-area">
              <div className="payslip-sheet">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: 12, marginBottom: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <BrandLogo branding={branding} size={38} />
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 700 }}>{branding?.company_legal_name || 'NexusHR Systems Inc.'}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Full & Final (F&F) Exit Settlement Statement</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12.5 }}>
                    <div><strong>Status:</strong> {printSettlement.status.toUpperCase()}</div>
                    <div><strong>LWD:</strong> {printSettlement.last_working_date}</div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13.5, marginBottom: 16 }}>
                  <div><strong>Employee:</strong> {printSettlement.employee_name} ({printSettlement.employee_code})</div>
                  <div><strong>Designation:</strong> {printSettlement.designation || '—'}</div>
                  <div><strong>Final Month Worked Days:</strong> {printSettlement.final_month_days} days</div>
                  <div><strong>Encashed Annual Leave:</strong> {printSettlement.leave_encashment_days} days</div>
                </div>

                <table style={{ marginBottom: 16 }}>
                  <thead>
                    <tr>
                      <th>Settlement Component</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Prorated Final Month Salary ({printSettlement.final_month_days} working days)</td>
                      <td className="text-right num">{formatCurrency(printSettlement.prorated_salary)}</td>
                    </tr>
                    <tr>
                      <td>Unused Annual Leave Encashment ({printSettlement.leave_encashment_days} days on Basic)</td>
                      <td className="text-right num">{formatCurrency(printSettlement.leave_encashment_amount)}</td>
                    </tr>
                    <tr>
                      <td>Approved Unpaid Reimbursements</td>
                      <td className="text-right num">{formatCurrency(printSettlement.pending_reimbursements)}</td>
                    </tr>
                    <tr>
                      <td>Active Salary Advance Recovery</td>
                      <td className="text-right num" style={{ color: '#dc2626' }}>-{formatCurrency(printSettlement.advance_recovery)}</td>
                    </tr>
                    <tr>
                      <td>Other Adjustments (Notice / Gratuity / Asset Clearance)</td>
                      <td className="text-right num">{formatCurrency(printSettlement.other_adjustments)}</td>
                    </tr>
                    <tr style={{ fontWeight: 700, fontSize: 15 }}>
                      <td>Net Full & Final Settlement Payable</td>
                      <td className="text-right num">{formatCurrency(printSettlement.net_settlement)}</td>
                    </tr>
                  </tbody>
                </table>

                {printSettlement.notes && (
                  <p style={{ fontSize: 12.5, color: '#475569' }}>
                    <strong>Remarks:</strong> {printSettlement.notes}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
