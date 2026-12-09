import bcrypt from 'bcryptjs';
import { enumerateDates, isWeekend, getMonthRange } from '../utils/dates.js';
import { calculateEmployeePayroll, round2 } from '../services/payrollCalculator.js';

export function ensureCoreDefaults(db) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const deptCount = db.prepare('SELECT COUNT(*) AS cnt FROM departments').get().cnt;
    if (deptCount === 0) {
      const insertDept = db.prepare('INSERT INTO departments (name, code) VALUES (?, ?)');
      for (const [name, code] of [
        ['Engineering', 'ENG'],
        ['Human Resources', 'HR'],
        ['Finance & Operations', 'FIN'],
        ['Product & Design', 'PRD'],
        ['Sales & Marketing', 'SLS'],
      ]) {
        insertDept.run(name, code);
      }
    }

    const ltCount = db.prepare('SELECT COUNT(*) AS cnt FROM leave_types').get().cnt;
    if (ltCount === 0) {
      const insertLeaveType = db.prepare(
        'INSERT INTO leave_types (code, name, annual_quota, is_paid, color) VALUES (?, ?, ?, ?, ?)'
      );
      for (const lt of [
        ['ANNUAL', 'Annual Leave', 18, 1, '#4f46e5'],
        ['SICK', 'Sick Leave', 10, 1, '#059669'],
        ['CASUAL', 'Casual Leave', 6, 1, '#0284c7'],
        ['UNPAID', 'Leave Without Pay', 0, 0, '#dc2626'],
      ]) {
        insertLeaveType.run(...lt);
      }
    }

    db.prepare('INSERT OR IGNORE INTO company_settings (id) VALUES (1)').run();

    const policyCount = db.prepare('SELECT COUNT(*) AS cnt FROM company_policies').get().cnt;
    if (policyCount === 0) {
      const insertPolicy = db.prepare(
        'INSERT INTO company_policies (title, category, version, summary, content, requires_ack) VALUES (?, ?, ?, ?, ?, 1)'
      );
      for (const p of [
        [
          'Code of Conduct & Workplace Ethics',
          'conduct',
          '1.0',
          'Core standards for professional conduct, anti-harassment, and respectful collaboration.',
          'All team members are expected to uphold integrity, mutual respect, zero tolerance for harassment or discrimination, and transparent conflict-of-interest reporting.',
        ],
        [
          'Leave, Attendance & Comp-Off Policy',
          'leave',
          '1.0',
          'Guidelines for daily attendance logging, planned leave requests, holidays, and weekend Comp-Off credits.',
          'Employees should clock in/out daily or submit approved leave requests in advance. Pre-approved work on weekends or company holidays is eligible for Compensatory Off credit upon HR review.',
        ],
        [
          'IT Security & Data Confidentiality',
          'security',
          '1.0',
          'Rules for safeguarding company laptops, credentials, payroll records, and client data.',
          'Company assets must be protected with strong passwords and full-disk encryption. Never share credentials or confidential payroll/employee data outside authorized channels.',
        ],
      ]) {
        insertPolicy.run(...p);
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function ensureSeeded(db) {
  ensureCoreDefaults(db);
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get();
  if (existing.cnt > 0) return false;

  const passwordHash = bcrypt.hashSync('password123', 10);

  db.exec('BEGIN IMMEDIATE;');
  try {
    const deptRows = db.prepare('SELECT id, code FROM departments').all();
    const deptIds = Object.fromEntries(deptRows.map((d) => [d.code, d.id]));

    const insertEmp = db.prepare(`
      INSERT INTO employees (
        employee_code, first_name, last_name, email, password_hash, role,
        department_id, designation, manager_id, employment_type, status,
        join_date, phone, bank_account_last4, tax_id,
        base_salary, hra, transport_allowance, special_allowance, pf_rate, health_insurance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const employeesSeed = [
      ['EMP-001', 'Elena', 'Rostova', 'elena.admin@payflow.io', 'admin', 'FIN', 'Chief People & Finance Officer', null, 'full_time', 'active', '2022-03-15', '+1-555-0101', '4821', 'TX-88412', 7500, 2200, 400, 900, 0.12, 200],
      ['EMP-002', 'Marcus', 'Vance', 'marcus.hr@payflow.io', 'hr', 'HR', 'HR & Payroll Manager', 1, 'full_time', 'active', '2023-01-10', '+1-555-0102', '7390', 'TX-77120', 5500, 1600, 350, 650, 0.12, 180],
      ['EMP-003', 'Priya', 'Nair', 'priya.eng@payflow.io', 'employee', 'ENG', 'Principal Software Engineer', 1, 'full_time', 'active', '2022-08-01', '+1-555-0103', '9104', 'TX-65901', 6800, 2000, 400, 800, 0.12, 180],
      ['EMP-004', 'David', 'Kim', 'david.eng@payflow.io', 'employee', 'ENG', 'Backend Engineer', 3, 'full_time', 'active', '2024-02-12', '+1-555-0104', '3319', 'TX-54219', 4800, 1400, 300, 500, 0.12, 150],
      ['EMP-005', 'Sofia', 'Alvarez', 'sofia.design@payflow.io', 'employee', 'PRD', 'Senior Product Designer', 1, 'full_time', 'active', '2023-06-05', '+1-555-0105', '6612', 'TX-41008', 5200, 1500, 300, 600, 0.12, 150],
      ['EMP-006', 'Liam', "O'Connor", 'liam.sales@payflow.io', 'employee', 'SLS', 'Account Executive', 1, 'full_time', 'active', '2024-05-20', '+1-555-0106', '2048', 'TX-39874', 4200, 1200, 450, 550, 0.12, 150],
      ['EMP-007', 'Aisha', 'Patel', 'aisha.fin@payflow.io', 'hr', 'FIN', 'Payroll Specialist', 1, 'full_time', 'active', '2023-11-01', '+1-555-0107', '5573', 'TX-29384', 4400, 1300, 300, 500, 0.12, 150],
      ['EMP-008', 'Noah', 'Chen', 'noah.eng@payflow.io', 'employee', 'ENG', 'QA Automation Engineer', 3, 'full_time', 'active', '2025-01-15', '+1-555-0108', '8820', 'TX-19203', 4000, 1100, 300, 400, 0.12, 150],
    ];

    const empIds = [];
    for (const e of employeesSeed) {
      const res = insertEmp.run(
        e[0], e[1], e[2], e[3], passwordHash, e[4],
        deptIds[e[5]], e[6], e[7], e[8], e[9],
        e[10], e[11], e[12], e[13],
        e[14], e[15], e[16], e[17], e[18], e[19]
      );
      empIds.push(Number(res.lastInsertRowid));
    }

    const ltRows = db.prepare('SELECT id, code, annual_quota FROM leave_types').all();
    const ltIds = Object.fromEntries(ltRows.map((t) => [t.code, t.id]));

    const holidays = [
      ['2026-01-01', "New Year's Day"],
      ['2026-05-25', 'Memorial Day'],
      ['2026-07-03', 'Independence Day Observed'],
      ['2026-09-07', 'Labor Day'],
      ['2026-11-26', 'Thanksgiving Day'],
      ['2026-12-25', 'Christmas Day'],
    ];
    const insertHoliday = db.prepare('INSERT OR IGNORE INTO company_holidays (holiday_date, name) VALUES (?, ?)');
    for (const h of holidays) insertHoliday.run(...h);
    const holidaySet = new Set(holidays.map((h) => h[0]));

    const insertBalance = db.prepare(`
      INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending)
      VALUES (?, ?, 2026, ?, 0, 0)
    `);
    for (const empId of empIds) {
      for (const lt of ltRows) {
        insertBalance.run(empId, lt.id, lt.annual_quota);
      }
    }

    const leaveRequestsSeed = [
      { empId: 4, type: 'ANNUAL', start: '2026-10-12', end: '2026-10-13', days: 2, half: 0, reason: 'Family autumn trip', status: 'approved', reviewer: 2, notes: 'Approved.' },
      { empId: 6, type: 'UNPAID', start: '2026-10-22', end: '2026-10-23', days: 2, half: 0, reason: 'Personal travel extension', status: 'approved', reviewer: 2, notes: 'Approved as unpaid leave.' },
      { empId: 5, type: 'SICK', start: '2026-11-05', end: '2026-11-06', days: 2, half: 0, reason: 'Seasonal flu recovery', status: 'approved', reviewer: 2, notes: 'Get well soon.' },
      { empId: 8, type: 'CASUAL', start: '2026-11-18', end: '2026-11-18', days: 1, half: 0, reason: 'Home utility installation', status: 'approved', reviewer: 2, notes: 'Approved.' },
      { empId: 4, type: 'UNPAID', start: '2026-11-27', end: '2026-11-27', days: 1, half: 0, reason: 'Extended Thanksgiving travel', status: 'approved', reviewer: 2, notes: 'Approved.' },
      { empId: 3, type: 'ANNUAL', start: '2026-12-21', end: '2026-12-24', days: 4, half: 0, reason: 'Year-end family holidays', status: 'pending', reviewer: null, notes: null },
      { empId: 6, type: 'CASUAL', start: '2026-12-10', end: '2026-12-11', days: 2, half: 0, reason: 'Attending sibling graduation', status: 'pending', reviewer: null, notes: null },
      { empId: 8, type: 'SICK', start: '2026-12-07', end: '2026-12-07', days: 0.5, half: 1, reason: 'Morning dental appointment', status: 'pending', reviewer: null, notes: null },
    ];

    const insertLeaveReq = db.prepare(`
      INSERT INTO leave_requests (
        employee_id, leave_type_id, start_date, end_date, days_count,
        is_half_day, reason, status, reviewed_by, review_notes, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateBalUsed = db.prepare(`
      UPDATE leave_balances SET used = used + ?
      WHERE employee_id = ? AND leave_type_id = ? AND year = 2026
    `);
    const updateBalPending = db.prepare(`
      UPDATE leave_balances SET pending = pending + ?
      WHERE employee_id = ? AND leave_type_id = ? AND year = 2026
    `);

    const approvedLeaveDateMap = new Map();
    for (const lr of leaveRequestsSeed) {
      const ltId = ltIds[lr.type];
      insertLeaveReq.run(
        lr.empId, ltId, lr.start, lr.end, lr.days, lr.half,
        lr.reason, lr.status, lr.reviewer, lr.notes,
        lr.status === 'approved' ? '2026-11-01 10:00:00' : null
      );
      if (lr.status === 'approved') {
        updateBalUsed.run(lr.days, lr.empId, ltId);
        for (const d of enumerateDates(lr.start, lr.end)) {
          approvedLeaveDateMap.set(`${lr.empId}:${d}`, lr);
        }
      } else if (lr.status === 'pending') {
        updateBalPending.run(lr.days, lr.empId, ltId);
      }
    }

    const insertAtt = db.prepare(`
      INSERT INTO attendance_records (
        employee_id, work_date, clock_in, clock_out, hours_worked, overtime_hours, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedMonths = [
      { year: 2026, month: 10, maxDate: '2026-10-31' },
      { year: 2026, month: 11, maxDate: '2026-11-30' },
      { year: 2026, month: 12, maxDate: '2026-12-03' },
    ];

    for (const { year, month, maxDate } of seedMonths) {
      const { startDate, endDate } = getMonthRange(year, month);
      const effectiveEnd = maxDate < endDate ? maxDate : endDate;
      for (const d of enumerateDates(startDate, effectiveEnd)) {
        if (isWeekend(d) || holidaySet.has(d)) continue;
        for (const empId of empIds) {
          if (approvedLeaveDateMap.has(`${empId}:${d}`)) continue;

          let clockIn = '09:00';
          let clockOut = '17:30';
          let hours = 8.5;
          let overtime = 0;
          let status = 'present';
          let notes = null;

          if (empId === 3 && (d === '2026-10-15' || d === '2026-11-12' || d === '2026-12-01')) {
            clockOut = '20:30';
            hours = 11.5;
            overtime = 3;
            notes = 'Release deployment support';
          } else if (empId === 4 && (d === '2026-11-19' || d === '2026-12-02')) {
            clockOut = '19:30';
            hours = 10.5;
            overtime = 2;
            notes = 'Database migration';
          } else if (empId === 5 && d.endsWith('04')) {
            status = 'remote';
            notes = 'WFH design sprint';
          } else if (empId === 6 && d === '2026-11-10') {
            clockIn = '09:42';
            status = 'late';
            hours = 7.8;
            notes = 'Client breakfast meeting';
          } else if (empId === 8 && d === '2026-10-28') {
            clockIn = '09:00';
            clockOut = '13:00';
            hours = 4;
            status = 'half_day';
            notes = 'Half-day personal errand';
          }

          if (d === '2026-12-03' && empId === 3) {
            clockOut = null;
            hours = 0;
            notes = 'Active shift';
          }
          if (d === '2026-12-03' && empId === 2) {
            continue;
          }

          insertAtt.run(empId, d, clockIn, clockOut, hours, overtime, status, notes);
        }
      }
    }

    const allEmployees = db.prepare('SELECT * FROM employees ORDER BY id').all();
    const insertRun = db.prepare(`
      INSERT INTO payroll_runs (
        month, year, status, working_days, total_gross, total_deductions,
        total_net, employee_count, generated_by, finalized_by, finalized_at, paid_at, notes
      ) VALUES (?, ?, 'paid', ?, ?, ?, ?, ?, 2, 1, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO payroll_items (
        payroll_run_id, employee_id, working_days, present_days, paid_leave_days,
        lop_days, overtime_hours, base_salary, hra, transport_allowance,
        special_allowance, overtime_pay, bonus, gross_salary, lop_deduction,
        pf_deduction, tax_deduction, professional_tax, insurance_deduction,
        other_deductions, total_deductions, net_pay, adjustment_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const [yr, mo, finAt, paidAt, note] of [
      [2026, 10, '2026-10-30 16:00:00', '2026-10-31 09:00:00', 'October 2026 regular payroll cycle'],
      [2026, 11, '2026-11-28 17:30:00', '2026-11-30 09:00:00', 'November 2026 payroll with Q4 performance bonuses'],
    ]) {
      const { startDate, endDate } = getMonthRange(yr, mo);
      const items = [];
      for (const emp of allEmployees) {
        const att = db.prepare(
          'SELECT * FROM attendance_records WHERE employee_id = ? AND work_date BETWEEN ? AND ?'
        ).all(emp.id, startDate, endDate);
        const leaves = db.prepare(`
          SELECT lr.*, lt.is_paid
          FROM leave_requests lr
          JOIN leave_types lt ON lt.id = lr.leave_type_id
          WHERE lr.employee_id = ? AND lr.status = 'approved'
            AND lr.start_date <= ? AND lr.end_date >= ?
        `).all(emp.id, endDate, startDate);

        const bonus = yr === 2026 && mo === 11 && (emp.id === 3 || emp.id === 6) ? 500 : 0;
        const item = calculateEmployeePayroll({
          employee: emp,
          year: yr,
          month: mo,
          holidayDates: holidaySet,
          attendanceRecords: att,
          approvedLeaves: leaves,
          bonus,
          adjustmentNotes: bonus > 0 ? 'Q4 spot recognition bonus' : null,
        });
        items.push(item);
      }

      const workingDays = items[0]?.working_days || 0;
      const totalGross = round2(items.reduce((s, i) => s + i.gross_salary, 0));
      const totalDed = round2(items.reduce((s, i) => s + i.total_deductions, 0));
      const totalNet = round2(items.reduce((s, i) => s + i.net_pay, 0));

      const runRes = insertRun.run(
        mo, yr, workingDays, totalGross, totalDed, totalNet,
        items.length, finAt, paidAt, note
      );
      const runId = Number(runRes.lastInsertRowid);

      for (const it of items) {
        insertItem.run(
          runId, it.employee_id, it.working_days, it.present_days, it.paid_leave_days,
          it.lop_days, it.overtime_hours, it.base_salary, it.hra, it.transport_allowance,
          it.special_allowance, it.overtime_pay, it.bonus, it.gross_salary, it.lop_deduction,
          it.pf_deduction, it.tax_deduction, it.professional_tax, it.insurance_deduction,
          it.other_deductions, it.total_deductions, it.net_pay, it.adjustment_notes
        );
      }
    }

    db.exec('COMMIT;');
    return true;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}
