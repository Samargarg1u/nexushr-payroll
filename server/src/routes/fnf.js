import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { getWorkingDaysInMonth, enumerateDates, isWeekend } from '../utils/dates.js';
import { round2 } from '../services/payrollCalculator.js';
import { logAudit, withTransaction } from '../db/database.js';

export function createFnfRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', requireRole('admin', 'hr'), (_req, res) => {
    const settlements = db
      .prepare(
        `SELECT f.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name
         FROM fnf_settlements f
         JOIN employees e ON e.id = f.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY f.id DESC`
      )
      .all();
    res.json({ settlements });
  });

  router.post('/calculate', requireRole('admin', 'hr'), (req, res) => {
    const { employee_id, last_working_date, other_adjustments = 0, notes = '' } = req.body || {};
    if (!employee_id || !last_working_date) {
      return res.status(400).json({ error: 'employee_id and last_working_date are required' });
    }

    const empId = Number(employee_id);
    const emp = db.prepare('SELECT * FROM employees WHERE id = ?').get(empId);
    if (!emp) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (emp.employee_code === 'EMP-001' && emp.role === 'admin') {
      return res.status(403).json({ error: 'Primary Admin cannot be placed into exit settlement' });
    }

    const existing = db.prepare('SELECT * FROM fnf_settlements WHERE employee_id = ?').get(empId);
    if (existing && existing.status !== 'draft') {
      return res.status(409).json({ error: `F&F settlement is already ${existing.status}` });
    }

    const year = Number(last_working_date.slice(0, 4));
    const month = Number(last_working_date.slice(5, 7));
    const holidays = db.prepare('SELECT holiday_date FROM company_holidays').all();
    const holidaySet = new Set(holidays.map((h) => h.holiday_date));
    const settings = db.prepare('SELECT workweek_type FROM company_settings WHERE id = 1').get();
    const workweekType = settings?.workweek_type || 'mon_fri';

    const { workingDates, count: monthWorkingDays } = getWorkingDaysInMonth(
      year,
      month,
      holidaySet,
      workweekType
    );

    const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
    const workedDays = enumerateDates(monthStart, last_working_date).filter(
      (d) => !isWeekend(d, workweekType) && !holidaySet.has(d)
    ).length;

    const fixedGross = round2(
      Number(emp.base_salary) +
        Number(emp.hra || 0) +
        Number(emp.transport_allowance || 0) +
        Number(emp.special_allowance || 0)
    );
    const proratedSalary = monthWorkingDays > 0 ? round2((fixedGross / monthWorkingDays) * workedDays) : 0;

    // Unused annual leave encashment based on basic salary daily rate
    const annualBal = db
      .prepare(
        `SELECT (lb.allocated - lb.used - lb.pending) AS available
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lt.code = 'ANNUAL' AND lb.year = ?`
      )
      .get(empId, year);
    const encashDays = Math.max(0, round2(annualBal?.available || 0));
    const dailyBasic = monthWorkingDays > 0 ? Number(emp.base_salary) / monthWorkingDays : 0;
    const leaveEncashmentAmount = round2(encashDays * dailyBasic);

    const reimbRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM reimbursements
         WHERE employee_id = ? AND status = 'approved' AND payroll_run_id IS NULL`
      )
      .get(empId);
    const pendingReimbursements = round2(reimbRow?.total || 0);

    const advRow = db
      .prepare(
        `SELECT COALESCE(SUM(remaining_balance), 0) AS total
         FROM salary_advances
         WHERE employee_id = ? AND status = 'approved' AND remaining_balance > 0`
      )
      .get(empId);
    const advanceRecovery = round2(advRow?.total || 0);

    const otherAdj = round2(Number(other_adjustments || 0));
    const netSettlement = round2(
      proratedSalary + leaveEncashmentAmount + pendingReimbursements - advanceRecovery + otherAdj
    );

    db.prepare(
      `INSERT INTO fnf_settlements (
        employee_id, last_working_date, final_month_days, prorated_salary,
        leave_encashment_days, leave_encashment_amount, pending_reimbursements,
        advance_recovery, other_adjustments, net_settlement, status, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
      ON CONFLICT(employee_id) DO UPDATE SET
        last_working_date = excluded.last_working_date,
        final_month_days = excluded.final_month_days,
        prorated_salary = excluded.prorated_salary,
        leave_encashment_days = excluded.leave_encashment_days,
        leave_encashment_amount = excluded.leave_encashment_amount,
        pending_reimbursements = excluded.pending_reimbursements,
        advance_recovery = excluded.advance_recovery,
        other_adjustments = excluded.other_adjustments,
        net_settlement = excluded.net_settlement,
        notes = excluded.notes`
    ).run(
      empId,
      last_working_date,
      workedDays,
      proratedSalary,
      encashDays,
      leaveEncashmentAmount,
      pendingReimbursements,
      advanceRecovery,
      otherAdj,
      netSettlement,
      notes || null,
      req.user.id
    );

    const settlement = db
      .prepare(
        `SELECT f.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name
         FROM fnf_settlements f
         JOIN employees e ON e.id = f.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE f.employee_id = ?`
      )
      .get(empId);

    logAudit(db, req.user.id, 'CALCULATE_FNF', 'fnf_settlement', settlement.id, {
      employee_id: empId,
      net_settlement: netSettlement,
    });
    res.status(201).json({ settlement });
  });

  router.post('/:id/finalize', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const settlement = db.prepare('SELECT * FROM fnf_settlements WHERE id = ?').get(id);
    if (!settlement) {
      return res.status(404).json({ error: 'F&F settlement not found' });
    }
    if (settlement.status !== 'draft') {
      return res.status(400).json({ error: `Settlement is already ${settlement.status}` });
    }

    withTransaction(db, () => {
      db.prepare("UPDATE fnf_settlements SET status = 'finalized', finalized_at = datetime('now') WHERE id = ?").run(
        id
      );
      db.prepare("UPDATE employees SET status = 'terminated', updated_at = datetime('now') WHERE id = ?").run(
        settlement.employee_id
      );
      db.prepare("UPDATE salary_advances SET remaining_balance = 0, status = 'completed' WHERE employee_id = ? AND status = 'approved'").run(
        settlement.employee_id
      );
      db.prepare("UPDATE reimbursements SET status = 'paid' WHERE employee_id = ? AND status = 'approved' AND payroll_run_id IS NULL").run(
        settlement.employee_id
      );
      logAudit(db, req.user.id, 'FINALIZE_FNF', 'fnf_settlement', id, {
        employee_id: settlement.employee_id,
      });
    });

    const updated = db
      .prepare(
        `SELECT f.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name
         FROM fnf_settlements f
         JOIN employees e ON e.id = f.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE f.id = ?`
      )
      .get(id);
    res.json({ settlement: updated });
  });

  return router;
}
