import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';
import { round2 } from '../services/payrollCalculator.js';

export function createAdvancesRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { status } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('sa.employee_id = ?');
      params.push(req.user.id);
    }
    if (status) {
      clauses.push('sa.status = ?');
      params.push(status);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const advances = db
      .prepare(
        `SELECT sa.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (app.first_name || ' ' || app.last_name) AS approved_by_name
         FROM salary_advances sa
         JOIN employees e ON e.id = sa.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees app ON app.id = sa.approved_by
         ${where}
         ORDER BY CASE sa.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, sa.id DESC`
      )
      .all(...params);

    res.json({ advances });
  });

  router.post('/', (req, res) => {
    const { amount, monthly_emi, reason } = req.body || {};
    const amt = round2(Number(amount));
    const emi = round2(Number(monthly_emi));
    if (!amt || amt <= 0 || !emi || emi <= 0 || !reason?.trim()) {
      return res.status(400).json({ error: 'Positive amount, monthly_emi, and reason are required' });
    }
    if (emi > amt) {
      return res.status(400).json({ error: 'monthly_emi cannot exceed the requested advance amount' });
    }

    const result = db
      .prepare(
        `INSERT INTO salary_advances (employee_id, amount, monthly_emi, remaining_balance, reason, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .run(req.user.id, amt, emi, amt, reason.trim());

    const advance = db
      .prepare(
        `SELECT sa.*, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM salary_advances sa JOIN employees e ON e.id = sa.employee_id
         WHERE sa.id = ?`
      )
      .get(result.lastInsertRowid);

    logAudit(db, req.user.id, 'REQUEST_ADVANCE', 'salary_advance', advance.id, {
      amount: amt,
      monthly_emi: emi,
    });
    res.status(201).json({ advance });
  });

  router.patch('/:id/review', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const { decision } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approved or rejected' });
    }

    const existing = db.prepare('SELECT * FROM salary_advances WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Salary advance request not found' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ error: `Advance request is already ${existing.status}` });
    }

    db.prepare(
      `UPDATE salary_advances
       SET status = ?, remaining_balance = ?, approved_by = ?, approved_at = datetime('now')
       WHERE id = ?`
    ).run(
      decision,
      decision === 'approved' ? existing.amount : 0,
      req.user.id,
      id
    );

    logAudit(db, req.user.id, `ADVANCE_${decision.toUpperCase()}`, 'salary_advance', id, {
      employee_id: existing.employee_id,
      amount: existing.amount,
    });

    const updated = db
      .prepare(
        `SELECT sa.*, (e.first_name || ' ' || e.last_name) AS employee_name,
                (app.first_name || ' ' || app.last_name) AS approved_by_name
         FROM salary_advances sa
         JOIN employees e ON e.id = sa.employee_id
         LEFT JOIN employees app ON app.id = sa.approved_by
         WHERE sa.id = ?`
      )
      .get(id);
    res.json({ advance: updated });
  });

  return router;
}
