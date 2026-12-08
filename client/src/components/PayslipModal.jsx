import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatCurrency, formatMonthYear } from '../api.js';
import BrandLogo from './BrandLogo.jsx';

export default function PayslipModal({ payslip, branding, onClose }) {
  if (!payslip) return null;

  const earnings = [
    { label: 'Basic Salary', amount: payslip.base_salary },
    { label: 'Housing Allowance (HRA)', amount: payslip.hra },
    { label: 'Transport Allowance', amount: payslip.transport_allowance },
    { label: 'Special Allowance', amount: payslip.special_allowance },
    { label: `Overtime Pay (${payslip.overtime_hours} hrs)`, amount: payslip.overtime_pay },
    { label: 'Bonus / Incentive', amount: payslip.bonus },
    { label: 'Expense Reimbursements', amount: payslip.reimbursement_pay || 0 },
  ];

  const deductions = [
    { label: `Loss of Pay (${payslip.lop_days} days)`, amount: payslip.lop_deduction },
    { label: 'Provident Fund (PF)', amount: payslip.pf_deduction },
    { label: 'Income Tax (TDS)', amount: payslip.tax_deduction },
    { label: 'Professional Tax', amount: payslip.professional_tax },
    { label: 'Health Insurance', amount: payslip.insurance_deduction },
    { label: 'Salary Advance / Loan EMI', amount: payslip.advance_deduction || 0 },
    { label: 'Other Deductions', amount: payslip.other_deductions },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header no-print">
          <h3 className="modal-title">
            Payslip — {formatMonthYear(payslip.year, payslip.month)}
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} />
              Print / Save PDF
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body payslip-print-area">
          <div className="payslip-sheet">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '2px solid var(--text-primary)',
                paddingBottom: 14,
                marginBottom: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <BrandLogo branding={branding} size={38} />
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>
                    {branding?.company_legal_name || 'NexusHR Systems Inc.'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Salary Statement · {formatMonthYear(payslip.year, payslip.month)}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span
                  className={`badge ${
                    payslip.run_status === 'paid'
                      ? 'badge-success'
                      : payslip.run_status === 'finalized'
                      ? 'badge-info'
                      : 'badge-warning'
                  }`}
                >
                  {payslip.run_status}
                </span>
                {payslip.paid_at && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                    Paid on {payslip.paid_at.slice(0, 10)}
                  </div>
                )}
              </div>
            </div>

            <div
              className="grid grid-2"
              style={{
                background: 'var(--bg-subtle)',
                padding: 14,
                borderRadius: 8,
                marginBottom: 16,
                fontSize: 13,
              }}
            >
              <div>
                <div><strong>Employee:</strong> {payslip.employee_name} ({payslip.employee_code})</div>
                <div><strong>Designation:</strong> {payslip.designation}</div>
                <div><strong>Department:</strong> {payslip.department_name}</div>
              </div>
              <div>
                <div><strong>Tax ID:</strong> {payslip.tax_id || 'N/A'}</div>
                <div><strong>Bank Account:</strong> {payslip.bank_account_last4 ? `•••• ${payslip.bank_account_last4}` : 'N/A'}</div>
                <div><strong>Join Date:</strong> {payslip.join_date}</div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(5, 1fr)',
                gap: 8,
                marginBottom: 18,
                textAlign: 'center',
              }}
            >
              {[
                ['Working Days', payslip.working_days],
                ['Present Days', payslip.present_days],
                ['Paid Leave', payslip.paid_leave_days],
                ['LOP Days', payslip.lop_days],
                ['Overtime Hrs', payslip.overtime_hours],
              ].map(([lbl, val]) => (
                <div
                  key={lbl}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    padding: '8px 6px',
                  }}
                >
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="num" style={{ fontSize: 15, fontWeight: 700 }}>{val}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-2" style={{ gap: 16, marginBottom: 18 }}>
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Earnings</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {earnings.map((e) => (
                      <tr key={e.label}>
                        <td>{e.label}</td>
                        <td className="text-right num">{formatCurrency(e.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                      <td>Gross Earnings</td>
                      <td className="text-right num">{formatCurrency(payslip.gross_salary)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Deductions</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deductions.map((d) => (
                      <tr key={d.label}>
                        <td>{d.label}</td>
                        <td className="text-right num">{formatCurrency(d.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                      <td>Total Deductions</td>
                      <td className="text-right num">{formatCurrency(payslip.total_deductions)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--primary-soft)',
                border: '1px solid #c7d2fe',
                borderRadius: 8,
                padding: '14px 18px',
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', textTransform: 'uppercase' }}>
                  Net Pay Disbursed
                </div>
                {payslip.adjustment_notes && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Note: {payslip.adjustment_notes}
                  </div>
                )}
              </div>
              <div className="num" style={{ fontSize: 24, fontWeight: 800, color: 'var(--primary)' }}>
                {formatCurrency(payslip.net_pay)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
