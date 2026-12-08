import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEmployeePayroll,
  calculateMonthlyIncomeTax,
  round2,
} from '../src/services/payrollCalculator.js';
import { getWorkingDaysInMonth, countWorkingDaysBetween } from '../src/utils/dates.js';

const baseEmployee = {
  id: 1,
  base_salary: 4000,
  hra: 1200,
  transport_allowance: 300,
  special_allowance: 500,
  pf_rate: 0.12,
  health_insurance: 150,
  join_date: '2024-01-01',
};

test('getWorkingDaysInMonth excludes weekends and holidays', () => {
  // Nov 2026: 30 days. Nov 1 is Sunday, Nov 26 is Thanksgiving holiday.
  const { workingDates, count } = getWorkingDaysInMonth(2026, 11, ['2026-11-26']);
  assert.equal(count, 20);
  assert.equal(workingDates.includes('2026-11-26'), false);
  assert.equal(workingDates.includes('2026-11-01'), false);
});

test('countWorkingDaysBetween skips weekends and holidays', () => {
  // Dec 24 (Thu) to Dec 28 (Mon) 2026 with Dec 25 holiday -> Thu 24 + Mon 28 = 2 days
  const days = countWorkingDaysBetween('2026-12-24', '2026-12-28', ['2026-12-25']);
  assert.equal(days, 2);
});

test('calculateMonthlyIncomeTax applies progressive brackets accurately', () => {
  assert.equal(calculateMonthlyIncomeTax(28000), 0);
  // 48,000 annual -> 18,000 * 10% = 1,800 / 12 = 150
  assert.equal(calculateMonthlyIncomeTax(48000), 150);
  // 84,000 annual -> (30k*10% + 24k*20%) = 3,000 + 4,800 = 7,800 / 12 = 650
  assert.equal(calculateMonthlyIncomeTax(84000), 650);
  // 120,000 annual -> (30k*10% + 40k*20% + 20k*30%) = 3k + 8k + 6k = 17k / 12 = 1416.67
  assert.equal(calculateMonthlyIncomeTax(120000), 1416.67);
});

test('calculateEmployeePayroll computes full month without LOP accurately', () => {
  const { workingDates } = getWorkingDaysInMonth(2026, 11, ['2026-11-26']);
  const attendanceRecords = workingDates.map((d) => ({
    work_date: d,
    status: 'present',
    hours_worked: 8.5,
    overtime_hours: 0,
  }));

  const res = calculateEmployeePayroll({
    employee: baseEmployee,
    year: 2026,
    month: 11,
    holidayDates: ['2026-11-26'],
    attendanceRecords,
    approvedLeaves: [],
  });

  assert.equal(res.working_days, 20);
  assert.equal(res.present_days, 20);
  assert.equal(res.lop_days, 0);
  assert.equal(res.gross_salary, 6000);
  assert.equal(res.pf_deduction, 480); // 12% of 4000
  assert.equal(res.tax_deduction, 450); // (6000*12=72000) -> (30k*0.1 + 12k*0.2)=5400/12 = 450
  assert.equal(res.professional_tax, 25);
  assert.equal(res.insurance_deduction, 150);
  assert.equal(res.total_deductions, 1105);
  assert.equal(res.net_pay, 4895);
});

test('calculateEmployeePayroll deducts LOP days and pays 1.5x overtime', () => {
  const { workingDates } = getWorkingDaysInMonth(2026, 11, ['2026-11-26']);
  const lopDate = workingDates[0];
  const otDate = workingDates[1];

  const attendanceRecords = workingDates
    .filter((d) => d !== lopDate)
    .map((d) => ({
      work_date: d,
      status: 'present',
      hours_worked: d === otDate ? 12.5 : 8.5,
      overtime_hours: d === otDate ? 4 : 0,
    }));

  const res = calculateEmployeePayroll({
    employee: baseEmployee,
    year: 2026,
    month: 11,
    holidayDates: ['2026-11-26'],
    attendanceRecords,
    approvedLeaves: [{ start_date: lopDate, end_date: lopDate, is_paid: 0, is_half_day: 0 }],
    bonus: 200,
  });

  assert.equal(res.present_days, 19);
  assert.equal(res.lop_days, 1);
  // Daily rate = 6000 / 20 = 300
  assert.equal(res.lop_deduction, 300);
  // Hourly basic rate = 4000 / (20*8) = 25; OT pay = 4 * 25 * 1.5 = 150
  assert.equal(res.overtime_pay, 150);
  assert.equal(res.gross_salary, 6350);
  // Earned basic ratio = 19/20 -> 3800 * 12% = 456
  assert.equal(res.pf_deduction, 456);
  assert.equal(res.net_pay, round2(res.gross_salary - res.total_deductions));
});

test('calculateEmployeePayroll pro-rates mid-month joiners', () => {
  const midJoiner = { ...baseEmployee, join_date: '2026-11-16' };
  const { workingDates } = getWorkingDaysInMonth(2026, 11, ['2026-11-26']);
  const attendanceRecords = workingDates
    .filter((d) => d >= '2026-11-16')
    .map((d) => ({ work_date: d, status: 'present', hours_worked: 8.5, overtime_hours: 0 }));

  const res = calculateEmployeePayroll({
    employee: midJoiner,
    year: 2026,
    month: 11,
    holidayDates: ['2026-11-26'],
    attendanceRecords,
    approvedLeaves: [],
  });

  assert.equal(res.present_days, 10);
  assert.equal(res.lop_days, 10);
  assert.equal(res.lop_deduction, 3000);
});
