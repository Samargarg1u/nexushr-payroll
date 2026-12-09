import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { getMonthRange, pad2 } from '../utils/dates.js';
import { calculateEmployeePayroll, calculateMonthlyIncomeTax, round2 } from '../services/payrollCalculator.js';
import { logAudit, withTransaction } from '../db/database.js';

function buildPayrollPreview(db, year, month, cutoffDate = null) {
  const { startDate, endDate } = getMonthRange(year, month);
  const holidays = db.prepare('SELECT holiday_date FROM company_holidays').all();
  const holidaySet = new Set(holidays.map((h) => h.holiday_date));
  const settings = db
    .prepare('SELECT overtime_multiplier, workweek_type, tax_slabs_json, pt_threshold, pt_amount FROM company_settings WHERE id = 1')
    .get();
  const overtimeMultiplier = Number(settings?.overtime_multiplier || 1.5);
  const workweekType = settings?.workweek_type || 'mon_fri';
  let taxSlabs;
  try {
    taxSlabs = settings?.tax_slabs_json ? JSON.parse(settings.tax_slabs_json) : undefined;
  } catch {
    taxSlabs = undefined;
  }
  const ptThreshold = settings?.pt_threshold !== undefined ? Number(settings.pt_threshold) : 2500;
  const ptAmount = settings?.pt_amount !== undefined ? Number(settings.pt_amount) : 25;

  const employees = db
    .prepare(
      `SELECT e.*, d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.status != 'terminated' AND e.join_date <= ?
       ORDER BY e.id`
    )
    .all(endDate);

  const items = [];
  for (const emp of employees) {
    const attendance = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date BETWEEN ? AND ?')
      .all(emp.id, startDate, endDate);
    const leaves = db
      .prepare(
        `SELECT lr.*, lt.is_paid
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.employee_id = ? AND lr.status = 'approved'
           AND lr.start_date <= ? AND lr.end_date >= ?`
      )
      .all(emp.id, endDate, startDate);

    const reimbRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM reimbursements
         WHERE employee_id = ? AND status = 'approved' AND payroll_run_id IS NULL
           AND expense_date <= ?`
      )
      .get(emp.id, endDate);

    const advRows = db
      .prepare(
        `SELECT id, monthly_emi, remaining_balance
         FROM salary_advances
         WHERE employee_id = ? AND status = 'approved' AND remaining_balance > 0`
      )
      .all(emp.id);
    const advanceDeduction = round2(
      advRows.reduce((s, a) => s + Math.min(Number(a.monthly_emi), Number(a.remaining_balance)), 0)
    );

    const decl = db
      .prepare(
        `SELECT regime, sec_80c, sec_80d, hra_exemption, other_exemptions
         FROM tax_declarations
         WHERE employee_id = ? AND tax_year = ? AND status = 'verified'`
      )
      .get(emp.id, year);
    const annualExemption =
      decl && decl.regime === 'old'
        ? round2(Number(decl.sec_80c || 0) + Number(decl.sec_80d || 0) + Number(decl.hra_exemption || 0) + Number(decl.other_exemptions || 0))
        : 0;

    const calc = calculateEmployeePayroll({
      employee: emp,
      year,
      month,
      holidayDates: holidaySet,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      reimbursementPay: reimbRow?.total || 0,
      advanceDeduction,
      cutoffDate,
      overtimeMultiplier,
      workweekType,
      taxSlabs,
      ptThreshold,
      ptAmount,
      annualExemption,
    });

    items.push({
      ...calc,
      employee_code: emp.employee_code,
      employee_name: `${emp.first_name} ${emp.last_name}`,
      designation: emp.designation,
      department_name: emp.department_name,
    });
  }

  const workingDays = items[0]?.working_days || 0;
  const totalGross = round2(items.reduce((s, i) => s + i.gross_salary, 0));
  const totalDeductions = round2(items.reduce((s, i) => s + i.total_deductions, 0));
  const totalNet = round2(items.reduce((s, i) => s + i.net_pay, 0));

  return {
    month,
    year,
    working_days: workingDays,
    employee_count: items.length,
    total_gross: totalGross,
    total_deductions: totalDeductions,
    total_net: totalNet,
    items,
  };
}

export function createPayrollRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/runs', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    if (isPrivileged) {
      const runs = db
        .prepare(
          `SELECT pr.*,
                  (g.first_name || ' ' || g.last_name) AS generated_by_name,
                  (f.first_name || ' ' || f.last_name) AS finalized_by_name
           FROM payroll_runs pr
           LEFT JOIN employees g ON g.id = pr.generated_by
           LEFT JOIN employees f ON f.id = pr.finalized_by
           ORDER BY pr.year DESC, pr.month DESC`
        )
        .all();
      return res.json({ runs });
    }

    const runs = db
      .prepare(
        `SELECT pr.id, pr.month, pr.year, pr.status, pr.working_days, pr.paid_at,
                pi.id AS item_id, pi.gross_salary, pi.total_deductions, pi.net_pay
         FROM payroll_runs pr
         JOIN payroll_items pi ON pi.payroll_run_id = pr.id
         WHERE pi.employee_id = ? AND pr.status IN ('finalized', 'paid')
         ORDER BY pr.year DESC, pr.month DESC`
      )
      .all(req.user.id);
    return res.json({ runs });
  });

  router.get('/payslips/my', (req, res) => {
    const payslips = db
      .prepare(
        `SELECT pi.*, pr.month, pr.year, pr.status AS run_status, pr.finalized_at, pr.paid_at,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, e.bank_account_last4, e.tax_id, e.join_date,
                d.name AS department_name
         FROM payroll_items pi
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         JOIN employees e ON e.id = pi.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE pi.employee_id = ? AND pr.status IN ('finalized', 'paid')
         ORDER BY pr.year DESC, pr.month DESC`
      )
      .all(req.user.id);

    res.json({ payslips });
  });

  router.get('/items/:itemId/payslip', (req, res) => {
    const itemId = Number(req.params.itemId);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const payslip = db
      .prepare(
        `SELECT pi.*, pr.month, pr.year, pr.status AS run_status, pr.finalized_at, pr.paid_at, pr.notes AS run_notes,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.email, e.designation, e.bank_account_last4, e.tax_id, e.join_date,
                d.name AS department_name
         FROM payroll_items pi
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         JOIN employees e ON e.id = pi.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE pi.id = ?`
      )
      .get(itemId);

    if (!payslip) {
      return res.status(404).json({ error: 'Payslip not found' });
    }
    if (!isPrivileged && payslip.employee_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (!isPrivileged && payslip.run_status === 'draft') {
      return res.status(403).json({ error: 'Draft payslips are not released yet' });
    }

    res.json({ payslip });
  });

  router.get('/runs/:id', (req, res) => {
    const runId = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const run = db
      .prepare(
        `SELECT pr.*,
                (g.first_name || ' ' || g.last_name) AS generated_by_name,
                (f.first_name || ' ' || f.last_name) AS finalized_by_name
         FROM payroll_runs pr
         LEFT JOIN employees g ON g.id = pr.generated_by
         LEFT JOIN employees f ON f.id = pr.finalized_by
         WHERE pr.id = ?`
      )
      .get(runId);

    if (!run) {
      return res.status(404).json({ error: 'Payroll run not found' });
    }

    if (!isPrivileged && run.status === 'draft') {
      return res.status(403).json({ error: 'Draft payroll runs are restricted to HR and Admin' });
    }

    const items = db
      .prepare(
        `SELECT pi.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, e.bank_account_last4, d.name AS department_name
         FROM payroll_items pi
         JOIN employees e ON e.id = pi.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE pi.payroll_run_id = ? ${isPrivileged ? '' : 'AND pi.employee_id = ?'}
         ORDER BY e.id`
      )
      .all(...(isPrivileged ? [runId] : [runId, req.user.id]));

    res.json({ run, items });
  });

  router.post('/runs/preview', requireRole('admin', 'hr'), (req, res) => {
    const year = Number(req.body?.year);
    const month = Number(req.body?.month);
    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Valid month (1-12) and year are required' });
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const cutoffDate = req.body?.cutoff_date || todayStr;
    const preview = buildPayrollPreview(db, year, month, cutoffDate);
    res.json({ preview });
  });

  router.post('/runs', requireRole('admin', 'hr'), (req, res) => {
    const year = Number(req.body?.year);
    const month = Number(req.body?.month);
    const notes = req.body?.notes || null;
    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Valid month (1-12) and year are required' });
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const cutoffDate = req.body?.cutoff_date || todayStr;

    const result = withTransaction(db, () => {
      const existing = db
        .prepare('SELECT * FROM payroll_runs WHERE month = ? AND year = ?')
        .get(month, year);

      if (existing && existing.status !== 'draft') {
        const err = new Error(`Payroll for ${year}-${pad2(month)} is already ${existing.status}`);
        err.status = 409;
        throw err;
      }

      const preview = buildPayrollPreview(db, year, month, cutoffDate);
      let runId;

      if (existing) {
        runId = existing.id;
        db.prepare('DELETE FROM payroll_items WHERE payroll_run_id = ?').run(runId);
        db.prepare(
          `UPDATE payroll_runs
           SET working_days = ?, total_gross = ?, total_deductions = ?, total_net = ?,
               employee_count = ?, generated_by = ?, notes = ?
           WHERE id = ?`
        ).run(
          preview.working_days,
          preview.total_gross,
          preview.total_deductions,
          preview.total_net,
          preview.employee_count,
          req.user.id,
          notes ?? existing.notes,
          runId
        );
      } else {
        const insertRun = db
          .prepare(
            `INSERT INTO payroll_runs (
              month, year, status, working_days, total_gross, total_deductions,
              total_net, employee_count, generated_by, notes
            ) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            month,
            year,
            preview.working_days,
            preview.total_gross,
            preview.total_deductions,
            preview.total_net,
            preview.employee_count,
            req.user.id,
            notes
          );
        runId = Number(insertRun.lastInsertRowid);
      }

      const insertItem = db.prepare(`
        INSERT INTO payroll_items (
          payroll_run_id, employee_id, working_days, present_days, paid_leave_days,
          lop_days, overtime_hours, base_salary, hra, transport_allowance,
          special_allowance, overtime_pay, bonus, reimbursement_pay, gross_salary, lop_deduction,
          pf_deduction, tax_deduction, professional_tax, insurance_deduction,
          advance_deduction, other_deductions, total_deductions, net_pay, adjustment_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const it of preview.items) {
        insertItem.run(
          runId, it.employee_id, it.working_days, it.present_days, it.paid_leave_days,
          it.lop_days, it.overtime_hours, it.base_salary, it.hra, it.transport_allowance,
          it.special_allowance, it.overtime_pay, it.bonus, it.reimbursement_pay || 0, it.gross_salary, it.lop_deduction,
          it.pf_deduction, it.tax_deduction, it.professional_tax, it.insurance_deduction,
          it.advance_deduction || 0, it.other_deductions, it.total_deductions, it.net_pay, it.adjustment_notes
        );
      }

      logAudit(db, req.user.id, 'GENERATE_PAYROLL_DRAFT', 'payroll_run', runId, { year, month });
      return runId;
    });

    const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(result);
    const items = db
      .prepare(
        `SELECT pi.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name
         FROM payroll_items pi
         JOIN employees e ON e.id = pi.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE pi.payroll_run_id = ?
         ORDER BY e.id`
      )
      .all(result);

    res.status(201).json({ run, items });
  });

  router.patch('/items/:itemId', requireRole('admin', 'hr'), (req, res) => {
    const itemId = Number(req.params.itemId);
    const { bonus, other_deductions, adjustment_notes } = req.body || {};

    const result = withTransaction(db, () => {
      const item = db
        .prepare(
          `SELECT pi.*, pr.status AS run_status, pr.year AS run_year
           FROM payroll_items pi
           JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
           WHERE pi.id = ?`
        )
        .get(itemId);

      if (!item) {
        const err = new Error('Payroll item not found');
        err.status = 404;
        throw err;
      }
      if (item.run_status !== 'draft') {
        const err = new Error('Only draft payroll runs can be adjusted');
        err.status = 400;
        throw err;
      }

      const nextBonus = bonus !== undefined ? round2(Math.max(0, Number(bonus))) : item.bonus;
      const nextOtherDed =
        other_deductions !== undefined ? round2(Math.max(0, Number(other_deductions))) : item.other_deductions;

      const fixedMonthly = round2(
        item.base_salary + item.hra + item.transport_allowance + item.special_allowance
      );
      const reimbPay = round2(item.reimbursement_pay || 0);
      const grossSalary = round2(fixedMonthly + item.overtime_pay + nextBonus + reimbPay);
      const earnedGross = Math.max(0, round2(fixedMonthly + item.overtime_pay + nextBonus - item.lop_deduction));
      const taxRow = db.prepare('SELECT tax_slabs_json FROM company_settings WHERE id = 1').get();
      let customSlabs;
      try {
        customSlabs = taxRow?.tax_slabs_json ? JSON.parse(taxRow.tax_slabs_json) : undefined;
      } catch {
        customSlabs = undefined;
      }
      const decl = db
        .prepare(
          `SELECT regime, sec_80c, sec_80d, hra_exemption, other_exemptions
           FROM tax_declarations
           WHERE employee_id = ? AND tax_year = ? AND status = 'verified'`
        )
        .get(item.employee_id, item.run_year);
      const annualExemption =
        decl && decl.regime === 'old'
          ? round2(Number(decl.sec_80c || 0) + Number(decl.sec_80d || 0) + Number(decl.hra_exemption || 0) + Number(decl.other_exemptions || 0))
          : 0;
      const taxDeduction = calculateMonthlyIncomeTax(
        Math.max(0, earnedGross * 12 - annualExemption),
        customSlabs
      );
      const totalDeductions = round2(
        item.lop_deduction +
          item.pf_deduction +
          taxDeduction +
          item.professional_tax +
          item.insurance_deduction +
          (item.advance_deduction || 0) +
          nextOtherDed
      );
      const netPay = round2(Math.max(0, grossSalary - totalDeductions));

      db.prepare(
        `UPDATE payroll_items
         SET bonus = ?, other_deductions = ?, gross_salary = ?, tax_deduction = ?,
             total_deductions = ?, net_pay = ?, adjustment_notes = ?
         WHERE id = ?`
      ).run(
        nextBonus,
        nextOtherDed,
        grossSalary,
        taxDeduction,
        totalDeductions,
        netPay,
        adjustment_notes !== undefined ? adjustment_notes : item.adjustment_notes,
        itemId
      );

      const totals = db
        .prepare(
          `SELECT COALESCE(SUM(gross_salary), 0) AS total_gross,
                  COALESCE(SUM(total_deductions), 0) AS total_deductions,
                  COALESCE(SUM(net_pay), 0) AS total_net
           FROM payroll_items WHERE payroll_run_id = ?`
        )
        .get(item.payroll_run_id);

      db.prepare(
        `UPDATE payroll_runs SET total_gross = ?, total_deductions = ?, total_net = ? WHERE id = ?`
      ).run(
        round2(totals.total_gross),
        round2(totals.total_deductions),
        round2(totals.total_net),
        item.payroll_run_id
      );

      logAudit(db, req.user.id, 'ADJUST_PAYROLL_ITEM', 'payroll_item', itemId, {
        bonus: nextBonus,
        other_deductions: nextOtherDed,
      });

      const updatedItem = db
        .prepare(
          `SELECT pi.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                  e.designation, d.name AS department_name
           FROM payroll_items pi
           JOIN employees e ON e.id = pi.employee_id
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE pi.id = ?`
        )
        .get(itemId);
      const updatedRun = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(item.payroll_run_id);
      return { item: updatedItem, run: updatedRun };
    });

    res.json(result);
  });

  router.post('/runs/:id/finalize', requireRole('admin'), (req, res) => {
    const runId = Number(req.params.id);
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId);
    if (!run) {
      return res.status(404).json({ error: 'Payroll run not found' });
    }
    if (run.status !== 'draft') {
      return res.status(400).json({ error: `Cannot finalize a payroll run in '${run.status}' state` });
    }

    db.prepare(
      `UPDATE payroll_runs
       SET status = 'finalized', finalized_by = ?, finalized_at = datetime('now')
       WHERE id = ?`
    ).run(req.user.id, runId);

    logAudit(db, req.user.id, 'FINALIZE_PAYROLL', 'payroll_run', runId);
    const updated = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId);
    res.json({ run: updated });
  });

  router.post('/runs/:id/mark-paid', requireRole('admin'), (req, res) => {
    const runId = Number(req.params.id);
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId);
    if (!run) {
      return res.status(404).json({ error: 'Payroll run not found' });
    }
    if (run.status !== 'finalized') {
      return res.status(400).json({ error: 'Payroll run must be finalized before marking as paid' });
    }

    const { endDate } = getMonthRange(run.year, run.month);
    withTransaction(db, () => {
      db.prepare(
        `UPDATE payroll_runs SET status = 'paid', paid_at = datetime('now') WHERE id = ?`
      ).run(runId);

      db.prepare(
        `UPDATE reimbursements
         SET status = 'paid', payroll_run_id = ?
         WHERE status = 'approved' AND payroll_run_id IS NULL AND expense_date <= ?
           AND employee_id IN (SELECT employee_id FROM payroll_items WHERE payroll_run_id = ?)`
      ).run(runId, endDate, runId);

      // Deduct active salary advance EMIs once per payroll run
      const runItems = db
        .prepare('SELECT employee_id, advance_deduction FROM payroll_items WHERE payroll_run_id = ? AND advance_deduction > 0')
        .all(runId);
      for (const ri of runItems) {
        const activeAdvances = db
          .prepare(
            `SELECT * FROM salary_advances
             WHERE employee_id = ? AND status = 'approved' AND remaining_balance > 0
             ORDER BY id ASC`
          )
          .all(ri.employee_id);
        for (const adv of activeAdvances) {
          const emi = round2(Math.min(Number(adv.monthly_emi), Number(adv.remaining_balance)));
          if (emi <= 0) continue;
          const nextRemaining = round2(Math.max(0, Number(adv.remaining_balance) - emi));
          const nextStatus = nextRemaining <= 0 ? 'completed' : 'approved';
          db.prepare(
            'INSERT OR IGNORE INTO advance_repayments (advance_id, payroll_run_id, amount_deducted) VALUES (?, ?, ?)'
          ).run(adv.id, runId, emi);
          db.prepare('UPDATE salary_advances SET remaining_balance = ?, status = ? WHERE id = ?').run(
            nextRemaining,
            nextStatus,
            adv.id
          );
        }
      }

      logAudit(db, req.user.id, 'MARK_PAYROLL_PAID', 'payroll_run', runId);
    });

    const updated = db.prepare('SELECT * FROM payroll_runs WHERE id = ?').get(runId);
    res.json({ run: updated });
  });

  router.get('/reports/annual', (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const rows = db
      .prepare(
        `SELECT e.id AS employee_id, e.employee_code,
                (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, e.bank_account_last4, e.tax_id,
                d.name AS department_name,
                COUNT(pi.id) AS months_count,
                COALESCE(SUM(pi.base_salary), 0) AS ytd_base,
                COALESCE(SUM(pi.overtime_pay), 0) AS ytd_overtime,
                COALESCE(SUM(pi.bonus), 0) AS ytd_bonus,
                COALESCE(SUM(pi.reimbursement_pay), 0) AS ytd_reimbursements,
                COALESCE(SUM(pi.gross_salary), 0) AS ytd_gross,
                COALESCE(SUM(pi.pf_deduction), 0) AS ytd_pf,
                COALESCE(SUM(pi.tax_deduction), 0) AS ytd_tax,
                COALESCE(SUM(pi.professional_tax), 0) AS ytd_pt,
                COALESCE(SUM(pi.advance_deduction), 0) AS ytd_advance,
                COALESCE(SUM(pi.total_deductions), 0) AS ytd_deductions,
                COALESCE(SUM(pi.net_pay), 0) AS ytd_net
         FROM payroll_items pi
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         JOIN employees e ON e.id = pi.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE pr.year = ? AND pr.status IN ('finalized', 'paid')
           ${isPrivileged ? '' : 'AND e.id = ?'}
         GROUP BY e.id
         ORDER BY e.id`
      )
      .all(...(isPrivileged ? [year] : [year, req.user.id]));

    res.json({ year, rows });
  });

  return router;
}
