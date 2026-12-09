import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { isWeekend } from '../utils/dates.js';
import { logAudit, withTransaction } from '../db/database.js';

export function createCompOffRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const where = isPrivileged ? '' : 'WHERE co.employee_id = ?';
    const params = isPrivileged ? [] : [req.user.id];

    const requests = db
      .prepare(
        `SELECT co.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM comp_off_requests co
         JOIN employees e ON e.id = co.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = co.reviewed_by
         ${where}
         ORDER BY CASE co.status WHEN 'pending' THEN 0 ELSE 1 END, co.worked_date DESC, co.id DESC`
      )
      .all(...params);

    res.json({ requests });
  });

  router.post('/', (req, res) => {
    const { worked_date, days_requested = 1, reason } = req.body || {};
    if (!worked_date || !/^\d{4}-\d{2}-\d{2}$/.test(worked_date) || !reason?.trim()) {
      return res.status(400).json({ error: 'Valid worked_date (YYYY-MM-DD) and reason are required' });
    }
    const days = Number(days_requested);
    if (days !== 0.5 && days !== 1) {
      return res.status(400).json({ error: 'days_requested must be 0.5 or 1' });
    }

    const settings = db.prepare('SELECT workweek_type FROM company_settings WHERE id = 1').get();
    const workweekType = settings?.workweek_type || 'mon_fri';
    const holiday = db.prepare('SELECT id FROM company_holidays WHERE holiday_date = ?').get(worked_date);

    if (!isWeekend(worked_date, workweekType) && !holiday) {
      return res.status(400).json({
        error: 'Comp-Off can only be claimed for work on company holidays or weekends',
      });
    }

    try {
      const ins = db
        .prepare(
          `INSERT INTO comp_off_requests (employee_id, worked_date, days_requested, reason, status)
           VALUES (?, ?, ?, ?, 'pending')`
        )
        .run(req.user.id, worked_date, days, String(reason).trim());

      const request = db
        .prepare(
          `SELECT co.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
           FROM comp_off_requests co JOIN employees e ON e.id = co.employee_id WHERE co.id = ?`
        )
        .get(ins.lastInsertRowid);

      logAudit(db, req.user.id, 'CLAIM_COMP_OFF', 'comp_off_request', request.id, { worked_date, days });
      res.status(201).json({ request });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'You already submitted a Comp-Off claim for this date' });
      }
      throw err;
    }
  });

  router.patch('/:id/review', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision, review_note = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be approved or rejected' });
    }

    const updated = withTransaction(db, () => {
      const existing = db.prepare('SELECT * FROM comp_off_requests WHERE id = ?').get(id);
      if (!existing) {
        const err = new Error('Comp-Off request not found');
        err.status = 404;
        throw err;
      }
      if (existing.status !== 'pending') {
        const err = new Error(`Comp-Off request is already ${existing.status}`);
        err.status = 400;
        throw err;
      }

      db.prepare(
        `UPDATE comp_off_requests
         SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(decision, req.user.id, String(review_note || '').trim() || null, id);

      if (decision === 'approved') {
        const year = Number(existing.worked_date.slice(0, 4));
        const annualType = db.prepare("SELECT id, annual_quota FROM leave_types WHERE code = 'ANNUAL'").get();
        if (annualType) {
          const bal = db
            .prepare('SELECT id FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?')
            .get(existing.employee_id, annualType.id, year);
          if (bal) {
            db.prepare('UPDATE leave_balances SET allocated = allocated + ? WHERE id = ?').run(
              existing.days_requested,
              bal.id
            );
          } else {
            db.prepare(
              'INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
            ).run(existing.employee_id, annualType.id, year, annualType.annual_quota + existing.days_requested);
          }
        }
      }

      logAudit(db, req.user.id, 'REVIEW_COMP_OFF', 'comp_off_request', id, {
        decision,
        days: existing.days_requested,
      });

      return db
        .prepare(
          `SELECT co.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                  (rev.first_name || ' ' || rev.last_name) AS reviewer_name
           FROM comp_off_requests co
           JOIN employees e ON e.id = co.employee_id
           LEFT JOIN employees rev ON rev.id = co.reviewed_by
           WHERE co.id = ?`
        )
        .get(id);
    });

    res.json({ request: updated });
  });

  return router;
}
