import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiRequest, formatCurrency, downloadCsv } from '../api.js';

export default function ReportsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    apiRequest(`/payroll/reports/annual?year=${year}`)
      .then((res) => setRows(res.rows || []))
      .catch((err) => setError(err.message));
  }, [year]);

  const totalGross = rows.reduce((s, r) => s + Number(r.ytd_gross || 0), 0);
  const totalTax = rows.reduce((s, r) => s + Number(r.ytd_tax || 0), 0);
  const totalPf = rows.reduce((s, r) => s + Number(r.ytd_pf || 0), 0);
  const totalNet = rows.reduce((s, r) => s + Number(r.ytd_net || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid grid-4">
        <div className="card kpi-card">
          <div className="kpi-top"><span>YTD Gross Paid ({year})</span></div>
          <div className="kpi-value num">{formatCurrency(totalGross)}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>YTD Income Tax (TDS)</span></div>
          <div className="kpi-value num">{formatCurrency(totalTax)}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>YTD Provident Fund</span></div>
          <div className="kpi-value num">{formatCurrency(totalPf)}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>YTD Net Disbursed</span></div>
          <div className="kpi-value num" style={{ color: 'var(--primary)' }}>{formatCurrency(totalNet)}</div>
        </div>
      </div>

      <div className="card payslip-print-area">
        <div className="toolbar no-print" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <h3 className="card-title">Annual Payroll & TDS Summary ({year})</h3>
            <select
              className="select"
              style={{ width: 105 }}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                downloadCsv(
                  `annual-tds-summary-${year}.csv`,
                  ['Code', 'Employee', 'Department', 'Tax ID', 'Months', 'YTD Gross', 'YTD PF', 'YTD TDS', 'YTD PT', 'Advance EMI', 'YTD Net'],
                  rows.map((r) => [
                    r.employee_code, r.employee_name, r.department_name || '',
                    r.tax_id || '', r.months_count, r.ytd_gross, r.ytd_pf, r.ytd_tax, r.ytd_pt, r.ytd_advance, r.ytd_net,
                  ])
                )
              }
            >
              <Download size={14} /> Export TDS CSV
            </button>
            {isPrivileged && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  downloadCsv(
                    `bank-payout-advice-${year}.csv`,
                    ['Employee Code', 'Beneficiary Name', 'Account Last 4', 'YTD Net Disbursed'],
                    rows.map((r) => [
                      r.employee_code, r.employee_name, r.bank_account_last4 ? `XXXX${r.bank_account_last4}` : 'N/A', r.ytd_net,
                    ])
                  )
                }
              >
                <Download size={14} /> Bank Payout Sheet
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print Report
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Tax ID</th>
                <th className="text-right">Months</th>
                <th className="text-right">YTD Gross</th>
                <th className="text-right">YTD PF</th>
                <th className="text-right">YTD TDS</th>
                <th className="text-right">Advance EMI</th>
                <th className="text-right">YTD Net</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No finalized or paid payroll runs found for {year}.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.employee_id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.employee_name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {r.employee_code} · {r.department_name}
                      </div>
                    </td>
                    <td className="num">{r.tax_id || '—'}</td>
                    <td className="text-right num">{r.months_count}</td>
                    <td className="text-right num">{formatCurrency(r.ytd_gross)}</td>
                    <td className="text-right num">{formatCurrency(r.ytd_pf)}</td>
                    <td className="text-right num">{formatCurrency(r.ytd_tax)}</td>
                    <td className="text-right num">{formatCurrency(r.ytd_advance)}</td>
                    <td className="text-right num" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                      {formatCurrency(r.ytd_net)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
