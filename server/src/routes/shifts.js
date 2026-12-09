import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit, withTransaction } from '../db/database.js';

export const SHIFT_PRESETS = [
  'General (09:00-17:30)',
  'Morning (07:00-15:30)',
  'Evening (14:00-22:30)',
  'Night (22:00-06:30)',
];

export function createShiftsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const rosterWhere = isPrivileged ? '' : 'WHERE sr.employee_id = ?';
    const reqWhere = isPrivileged ? '' : 'WHERE scr.employee_id = ?';
    const params = isPrivileged ? [] : [req.user.id];

    const rosters = db
      .prepare(
        `SELECT sr.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (ab.first_name || ' ' || ab.last_name) AS assigned_by_name
         FROM shift_rosters sr
         JOIN employees e ON e.id = sr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees ab ON ab.id = sr.assigned_by
         ${rosterWhere}
         ORDER BY sr.effective_from DESC, sr.id DESC`
      )
      .all(...params);

    const requests = db
      .prepare(
        `SELECT scr.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.shift_name AS current_shift, d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM shift_change_requests scr
         JOIN employees e ON e.id = scr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = scr.reviewed_by
         ${reqWhere}
         ORDER BY CASE scr.status WHEN 'pending' THEN 0 ELSE 1 END, scr.id DESC`
      )
      .all(...params);

    const employees = isPrivileged
      ? db
          .prepare(
            `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.shift_name, d.name AS department_name
             FROM employees e LEFT JOIN departments d ON d.id = e.department_id
             WHERE e.status != 'terminated' ORDER BY e.id`
          )
          .all()
      : [
          {
            id: req.user.id,
            employee_code: req.user.employee_code,
            first_name: req.user.first_name,
            last_name: req.user.last_name,
            shift_name: req.user.shift_name,
            department_name: req.user.department_name,
          },
        ];

    res.json({ presets: SHIFT_PRESETS, rosters, requests, employees });
  });

  router.post('/rosters', requireRole('admin', 'hr'), (req, res) => {
    const { employee_id, shift_name, effective_from, effective_to = null, notes = '' } = req.body || {};
    if (!employee_id || !shift_name?.trim() || !effective_from) {
      return res.status(400).json({ error: 'employee_id, shift_name, and effective_from are required' });
    }

    const empId = Number(employee_id);
    const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(empId);
    if (!emp) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const roster = withTransaction(db, () => {
      const ins = db
        .prepare(
          `INSERT INTO shift_rosters (employee_id, shift_name, effective_from, effective_to, notes, assigned_by)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(empId, String(shift_name).trim(), effective_from, effective_to || null, String(notes || '').trim() || null, req.user.id);

      db.prepare("UPDATE employees SET shift_name = ?, updated_at = datetime('now') WHERE id = ?").run(
        String(shift_name).trim(),
        empId
      );

      logAudit(db, req.user.id, 'ASSIGN_SHIFT', 'shift_roster', ins.lastInsertRowid, {
        employee_id: empId,
        shift_name,
      });

      return db
        .prepare(
          `SELECT sr.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
           FROM shift_rosters sr JOIN employees e ON e.id = sr.employee_id WHERE sr.id = ?`
        )
        .get(ins.lastInsertRowid);
    });

    res.status(201).json({ roster });
  });

  router.post('/requests', (req, res) => {
    const { requested_shift, effective_date, reason } = req.body || {};
    if (!requested_shift?.trim() || !effective_date || !reason?.trim()) {
      return res.status(400).json({ error: 'requested_shift, effective_date, and reason are required' });
    }

    const ins = db
      .prepare(
        `INSERT INTO shift_change_requests (employee_id, requested_shift, effective_date, reason, status)
         VALUES (?, ?, ?, ?, 'pending')`
      )
      .run(req.user.id, String(requested_shift).trim(), effective_date, String(reason).trim());

    const request = db
      .prepare(
        `SELECT scr.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM shift_change_requests scr JOIN employees e ON e.id = scr.employee_id WHERE scr.id = ?`
      )
      .get(ins.lastInsertRowid);

    logAudit(db, req.user.id, 'REQUEST_SHIFT_CHANGE', 'shift_change_request', request.id, { requested_shift });
    res.status(201).json({ request });
  });

  router.patch('/requests/:id/review', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision, review_note = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be approved or rejected' });
    }

    const updated = withTransaction(db, () => {
      const existing = db.prepare('SELECT * FROM shift_change_requests WHERE id = ?').get(id);
      if (!existing) {
        const err = new Error('Shift change request not found');
        err.status = 404;
        throw err;
      }
      if (existing.status !== 'pending') {
        const err = new Error(`Shift request is already ${existing.status}`);
        err.status = 400;
        throw err;
      }

      db.prepare(
        `UPDATE shift_change_requests
         SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(decision, req.user.id, String(review_note || '').trim() || null, id);

      if (decision === 'approved') {
        db.prepare("UPDATE employees SET shift_name = ?, updated_at = datetime('now') WHERE id = ?").run(
          existing.requested_shift,
          existing.employee_id
        );
        db.prepare(
          `INSERT INTO shift_rosters (employee_id, shift_name, effective_from, notes, assigned_by)
           VALUES (?, ?, ?, 'Approved shift change request', ?)`
        ).run(existing.employee_id, existing.requested_shift, existing.effective_date, req.user.id);
      }

      logAudit(db, req.user.id, 'REVIEW_SHIFT_CHANGE', 'shift_change_request', id, { decision });
      return db
        .prepare(
          `SELECT scr.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
           FROM shift_change_requests scr JOIN employees e ON e.id = scr.employee_id WHERE scr.id = ?`
        )
        .get(id);
    });

    res.json({ request: updated });
  });

  return router;
}
