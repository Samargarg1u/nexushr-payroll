import { enumerateDates, getMonthRange, getWorkingDaysInMonth } from '../utils/dates.js';

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export const DEFAULT_TAX_SLABS = [
  { upto: 30000, rate: 0 },
  { upto: 60000, rate: 0.1 },
  { upto: 100000, rate: 0.2 },
  { upto: null, rate: 0.3 },
];

/**
 * Progressive annualized income tax divided by 12 using configurable brackets.
 */
export function calculateMonthlyIncomeTax(annualTaxableIncome, slabs = DEFAULT_TAX_SLABS) {
  if (annualTaxableIncome <= 0) return 0;
  const activeSlabs = Array.isArray(slabs) && slabs.length > 0 ? slabs : DEFAULT_TAX_SLABS;
  let annualTax = 0;
  let prevCap = 0;

  for (const slab of activeSlabs) {
    if (annualTaxableIncome <= prevCap) break;
    const cap = slab.upto === null || slab.upto === undefined ? Infinity : Number(slab.upto);
    const taxableInBand = Math.max(0, Math.min(annualTaxableIncome, cap) - prevCap);
    annualTax += taxableInBand * Number(slab.rate || 0);
    prevCap = cap;
    if (cap === Infinity) break;
  }

  return round2(annualTax / 12);
}

/**
 * Computes attendance/leave breakdown and full payroll line item for one employee.
 */
export function calculateEmployeePayroll({
  employee,
  year,
  month,
  holidayDates = [],
  attendanceRecords = [],
  approvedLeaves = [],
  bonus = 0,
  reimbursementPay = 0,
  advanceDeduction = 0,
  otherDeductions = 0,
  adjustmentNotes = null,
  cutoffDate = null,
  overtimeMultiplier = 1.5,
  workweekType = 'mon_fri',
  taxSlabs = DEFAULT_TAX_SLABS,
  ptThreshold = 2500,
  ptAmount = 25,
  annualExemption = 0,
}) {
  const { startDate, endDate } = getMonthRange(year, month);
  const effectiveCutoff = cutoffDate || endDate;
  const { workingDates, count: workingDays } = getWorkingDaysInMonth(
    year,
    month,
    holidayDates,
    workweekType
  );

  const attendanceByDate = new Map();
  let overtimeHours = 0;
  for (const rec of attendanceRecords) {
    attendanceByDate.set(rec.work_date, rec);
    overtimeHours += Number(rec.overtime_hours || 0);
  }

  // Expand approved leaves to per-date map within this month
  const leaveByDate = new Map();
  for (const leave of approvedLeaves) {
    const overlapStart = leave.start_date > startDate ? leave.start_date : startDate;
    const overlapEnd = leave.end_date < endDate ? leave.end_date : endDate;
    if (overlapStart > overlapEnd) continue;
    for (const d of enumerateDates(overlapStart, overlapEnd)) {
      leaveByDate.set(d, {
        isPaid: Boolean(leave.is_paid),
        weight: leave.is_half_day ? 0.5 : 1,
      });
    }
  }

  let presentDays = 0;
  let paidLeaveDays = 0;
  let lopDays = 0;

  for (const d of workingDates) {
    if (employee.join_date && d < employee.join_date) {
      lopDays += 1;
      continue;
    }

    const leave = leaveByDate.get(d);
    const att = attendanceByDate.get(d);

    if (leave && leave.weight === 1) {
      if (leave.isPaid) {
        paidLeaveDays += 1;
      } else {
        lopDays += 1;
      }
      continue;
    }

    if (leave && leave.weight === 0.5) {
      if (leave.isPaid) {
        paidLeaveDays += 0.5;
      } else {
        lopDays += 0.5;
      }
      if (att && (att.status === 'present' || att.status === 'late' || att.status === 'remote' || att.status === 'half_day')) {
        presentDays += 0.5;
      } else if (d <= effectiveCutoff) {
        lopDays += 0.5;
      } else {
        presentDays += 0.5;
      }
      continue;
    }

    if (att) {
      if (att.status === 'present' || att.status === 'late' || att.status === 'remote') {
        presentDays += 1;
      } else if (att.status === 'half_day') {
        presentDays += 0.5;
        lopDays += 0.5;
      } else if (att.status === 'absent') {
        lopDays += 1;
      }
    } else if (d <= effectiveCutoff) {
      lopDays += 1;
    } else {
      // Future working days after cutoff in an ongoing month are projected as present
      presentDays += 1;
    }
  }

  const baseSalary = round2(employee.base_salary);
  const hra = round2(employee.hra || 0);
  const transportAllowance = round2(employee.transport_allowance || 0);
  const specialAllowance = round2(employee.special_allowance || 0);
  const fixedMonthly = round2(baseSalary + hra + transportAllowance + specialAllowance);

  const dailyRate = workingDays > 0 ? fixedMonthly / workingDays : 0;
  const hourlyBasicRate = workingDays > 0 ? baseSalary / (workingDays * 8) : 0;

  const overtimePay = round2(overtimeHours * hourlyBasicRate * overtimeMultiplier);
  const bonusAmt = round2(bonus || 0);
  const reimbursementAmt = round2(reimbursementPay || 0);
  const grossSalary = round2(fixedMonthly + overtimePay + bonusAmt + reimbursementAmt);

  const lopDeduction = round2(dailyRate * lopDays);
  const earnedRatio = workingDays > 0 ? Math.max(0, (workingDays - lopDays) / workingDays) : 0;
  const earnedBasic = round2(baseSalary * earnedRatio);
  const pfDeduction = round2(earnedBasic * (employee.pf_rate ?? 0.12));

  const earnedGross = Math.max(0, round2(fixedMonthly + overtimePay + bonusAmt - lopDeduction));
  const taxableAnnual = Math.max(0, earnedGross * 12 - Number(annualExemption || 0));
  const taxDeduction = calculateMonthlyIncomeTax(taxableAnnual, taxSlabs);
  const professionalTax = earnedGross >= ptThreshold ? round2(ptAmount) : 0;
  const insuranceDeduction = earnedGross > 0 ? round2(employee.health_insurance ?? 150) : 0;
  const advanceDedAmt = round2(advanceDeduction || 0);
  const otherDedAmt = round2(otherDeductions || 0);

  const totalDeductions = round2(
    lopDeduction +
      pfDeduction +
      taxDeduction +
      professionalTax +
      insuranceDeduction +
      advanceDedAmt +
      otherDedAmt
  );

  const netPay = round2(Math.max(0, grossSalary - totalDeductions));

  return {
    employee_id: employee.id,
    working_days: workingDays,
    present_days: round2(presentDays),
    paid_leave_days: round2(paidLeaveDays),
    lop_days: round2(lopDays),
    overtime_hours: round2(overtimeHours),
    base_salary: baseSalary,
    hra,
    transport_allowance: transportAllowance,
    special_allowance: specialAllowance,
    overtime_pay: overtimePay,
    bonus: bonusAmt,
    reimbursement_pay: reimbursementAmt,
    gross_salary: grossSalary,
    lop_deduction: lopDeduction,
    pf_deduction: pfDeduction,
    tax_deduction: taxDeduction,
    professional_tax: professionalTax,
    insurance_deduction: insuranceDeduction,
    advance_deduction: advanceDedAmt,
    other_deductions: otherDedAmt,
    total_deductions: totalDeductions,
    net_pay: netPay,
    adjustment_notes: adjustmentNotes,
  };
}
