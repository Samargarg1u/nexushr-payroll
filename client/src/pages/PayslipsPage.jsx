import React, { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { apiRequest, formatCurrency, formatMonthYear } from '../api.js';
import PayslipModal from '../components/PayslipModal.jsx';

export default function PayslipsPage({ branding }) {
  const [payslips, setPayslips] = useState([]);
  const [selectedPayslip, setSelectedPayslip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/payroll/payslips/my')
      .then((res) => setPayslips(res.payslips || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Released Monthly Payslips</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pay Period</th>
                <th className="text-right">Working / Present</th>
                <th className="text-right">Gross Earnings</th>
                <th className="text-right">Total Deductions</th>
                <th className="text-right">Net Pay</th>
                <th>Status</th>
                <th className="text-right">Payslip</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Loading payslips...
                  </td>
                </tr>
              ) : payslips.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No finalized or paid payslips available yet.
                  </td>
                </tr>
              ) : (
                payslips.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 700 }}>{formatMonthYear(p.year, p.month)}</td>
                    <td className="text-right num">
                      {p.working_days} / {p.present_days}
                    </td>
                    <td className="text-right num">{formatCurrency(p.gross_salary)}</td>
                    <td className="text-right num">{formatCurrency(p.total_deductions)}</td>
                    <td className="text-right num" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                      {formatCurrency(p.net_pay)}
                    </td>
                    <td>
                      <span className={`badge ${p.run_status === 'paid' ? 'badge-success' : 'badge-info'}`}>
                        {p.run_status}
                      </span>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedPayslip(p)}
                      >
                        <FileText size={14} /> View / Print
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PayslipModal payslip={selectedPayslip} branding={branding} onClose={() => setSelectedPayslip(null)} />
    </div>
  );
}
