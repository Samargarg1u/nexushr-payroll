import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { countWorkingDaysBetween, enumerateDates, isWeekend } from '../utils/dates.js';
import { logAudit, withTransaction } from '../db/database.js';

export function createLeaveRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/types', (_req, res) => {
    const types = db.prepare('SELECT * FROM leave_types ORDER BY id').all();
    res.json({ leaveTypes: types });
  });

  router.put('/types/:id', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM leave_types WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Leave type not found' });
    }
    const { name, annual_quota, is_paid } = req.body || {};
    const nextQuota = annual_quota !== undefined ? Number(annual_quota) : existing.annual_quota;
    db.prepare('UPDATE leave_types SET name = ?, annual_quota = ?, is_paid = ? WHERE id = ?').run(
      name ? String(name).trim() : existing.name,
      nextQuota,
      is_paid !== undefined ? (is_paid ? 1 : 0) : existing.is_paid,
      id
    );
    const currentYear = new Date().getFullYear();
    db.prepare('UPDATE leave_balances SET allocated = ? WHERE leave_type_id = ? AND year = ?').run(
      nextQuota,
      id,
      currentYear
    );
    const updated = db.prepare('SELECT * FROM leave_types WHERE id = ?').get(id);
    logAudit(db, req.user.id, 'UPDATE_LEAVE_TYPE', 'leave_type', id, updated);
    res.json({ leaveType: updated });
  });

  router.get('/holidays', (_req, res) => {
    const holidays = db.prepare('SELECT * FROM company_holidays ORDER BY holiday_date').all();
    res.json({ holidays });
  });

  router.delete('/holidays/:id', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM company_holidays WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Holiday not found' });
    }
    logAudit(db, req.user.id, 'DELETE_HOLIDAY', 'holiday', id);
    res.json({ deleted: id });
  });

  router.post('/holidays', requireRole('admin', 'hr'), (req, res) => {
    const { holiday_date, start_date, end_date, name, skip_weekends = false } = req.body || {};
    const effectiveStart = start_date || holiday_date;
    const effectiveEnd = end_date || effectiveStart;

    if (!effectiveStart || !name?.trim()) {
      return res.status(400).json({ error: 'start_date (or holiday_date) and name are required' });
    }
    if (effectiveStart > effectiveEnd) {
      return res.status(400).json({ error: 'start_date cannot be after end_date' });
    }

    const allDates = enumerateDates(effectiveStart, effectiveEnd);
    if (allDates.length > 60) {
      return res.status(400).json({ error: 'Holiday range cannot exceed 60 days at once' });
    }

    const settingsRow = db.prepare('SELECT workweek_type FROM company_settings WHERE id = 1').get();
    const workweekType = settingsRow?.workweek_type || 'mon_fri';
    const targetDates = skip_weekends ? allDates.filter((d) => !isWeekend(d, workweekType)) : allDates;
    if (targetDates.length === 0) {
      return res.status(400).json({ error: 'Selected date range has only weekends' });
    }

    const cleanName = String(name).trim();
    const inserted = withTransaction(db, () => {
      const insertStmt = db.prepare(
        'INSERT OR IGNORE INTO company_holidays (holiday_date, name) VALUES (?, ?)'
      );
      const selectStmt = db.prepare('SELECT * FROM company_holidays WHERE holiday_date = ?');
      const created = [];
      for (const d of targetDates) {
        const info = insertStmt.run(d, cleanName);
        if (info.changes > 0) {
          created.push(selectStmt.get(d));
        }
      }
      if (created.length === 0) {
        const err = new Error('Holiday(s) already exist for all selected dates');
        err.status = 409;
        throw err;
      }
      logAudit(db, req.user.id, 'CREATE_HOLIDAY', 'holiday', created[0].id, {
        start_date: effectiveStart,
        end_date: effectiveEnd,
        name: cleanName,
        addedCount: created.length,
      });
      return created;
    });

    res.status(201).json({
      holiday: inserted[0],
      holidays: inserted,
      addedCount: inserted.length,
    });
  });

  router.get('/balances', (req, res) => {
    const year = Number(req.query.year) || 2026;
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const targetEmpId = isPrivileged && req.query.employee_id ? Number(req.query.employee_id) : req.user.id;

    // Auto-ensure balance rows exist for requested year
    const leaveTypes = db.prepare('SELECT * FROM leave_types').all();
    const insertBal = db.prepare(
      'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
    );
    for (const lt of leaveTypes) {
      insertBal.run(targetEmpId, lt.id, year, lt.annual_quota);
    }

    const balances = db
      .prepare(
        `SELECT lb.*, lt.code, lt.name, lt.is_paid, lt.color,
                (lb.allocated - lb.used - lb.pending) AS available
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lb.year = ?
         ORDER BY lt.id`
      )
      .all(targetEmpId, year);

    res.json({ employee_id: targetEmpId, year, balances });
  });

  router.get('/requests', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { status, employee_id, department_id } = req.query;

    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('lr.employee_id = ?');
      params.push(req.user.id);
    } else if (employee_id) {
      clauses.push('lr.employee_id = ?');
      params.push(Number(employee_id));
    }

    if (status) {
      clauses.push('lr.status = ?');
      params.push(status);
    }
    if (department_id) {
      clauses.push('e.department_id = ?');
      params.push(Number(department_id));
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const requests = db
      .prepare(
        `SELECT lr.*,
                lt.code AS leave_code, lt.name AS leave_type_name, lt.is_paid, lt.color,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         JOIN employees e ON e.id = lr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = lr.reviewed_by
         ${where}
         ORDER BY CASE lr.status WHEN 'pending' THEN 0 ELSE 1 END, lr.created_at DESC, lr.id DESC`
      )
      .all(...params);

    res.json({ requests });
  });

  router.post('/requests', (req, res) => {
    const { leave_type_id, start_date, end_date, is_half_day = false, reason, employee_id } = req.body || {};
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const targetEmpId = isPrivileged && employee_id ? Number(employee_id) : req.user.id;

    if (!leave_type_id || !start_date || !end_date || !reason?.trim()) {
      return res.status(400).json({ error: 'leave_type_id, start_date, end_date, and reason are required' });
    }
    if (start_date > end_date) {
      return res.status(400).json({ error: 'start_date cannot be after end_date' });
    }
    if (is_half_day && start_date !== end_date) {
      return res.status(400).json({ error: 'Half-day leave must start and end on the same date' });
    }

    const leaveType = db.prepare('SELECT * FROM leave_types WHERE id = ?').get(Number(leave_type_id));
    if (!leaveType) {
      return res.status(404).json({ error: 'Leave type not found' });
    }

    const holidayRows = db.prepare('SELECT holiday_date FROM company_holidays').all();
    const holidaySet = new Set(holidayRows.map((h) => h.holiday_date));
    const settingsRow = db.prepare('SELECT workweek_type FROM company_settings WHERE id = 1').get();
    const workweekType = settingsRow?.workweek_type || 'mon_fri';
    const workingDays = countWorkingDaysBetween(start_date, end_date, holidaySet, workweekType);

    if (workingDays === 0) {
      return res.status(400).json({ error: 'Selected range contains no working days (only weekends/holidays)' });
    }

    const daysCount = is_half_day ? 0.5 : workingDays;
    const year = Number(start_date.slice(0, 4));

    // Overlap check
    const overlap = db
      .prepare(
        `SELECT id, start_date, end_date, status FROM leave_requests
         WHERE employee_id = ? AND status IN ('pending', 'approved')
           AND start_date <= ? AND end_date >= ?`
      )
      .get(targetEmpId, end_date, start_date);

    if (overlap) {
      return res.status(409).json({
        error: `Overlaps with existing ${overlap.status} leave (${overlap.start_date} to ${overlap.end_date})`,
      });
    }

    const created = withTransaction(db, () => {
      db.prepare(
        'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
      ).run(targetEmpId, leaveType.id, year, leaveType.annual_quota);

      const bal = db
        .prepare('SELECT * FROM leave_balances WHERE employee_id = ? AND leave_type_id = ? AND year = ?')
        .get(targetEmpId, leaveType.id, year);

      if (leaveType.annual_quota > 0) {
        const available = bal.allocated - bal.used - bal.pending;
        if (daysCount > available) {
          const err = new Error(
            `Insufficient ${leaveType.name} balance: requested ${daysCount} day(s), available ${available} day(s)`
          );
          err.status = 400;
          throw err;
        }
      }

      const result = db
        .prepare(
          `INSERT INTO leave_requests (
            employee_id, leave_type_id, start_date, end_date, days_count, is_half_day, reason, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(targetEmpId, leaveType.id, start_date, end_date, daysCount, is_half_day ? 1 : 0, reason.trim());

      db.prepare(
        'UPDATE leave_balances SET pending = pending + ? WHERE employee_id = ? AND leave_type_id = ? AND year = ?'
      ).run(daysCount, targetEmpId, leaveType.id, year);

      const row = db
        .prepare(
          `SELECT lr.*, lt.code AS leave_code, lt.name AS leave_type_name, lt.is_paid, lt.color,
                  (e.first_name || ' ' || e.last_name) AS employee_name
           FROM leave_requests lr
           JOIN leave_types lt ON lt.id = lr.leave_type_id
           JOIN employees e ON e.id = lr.employee_id
           WHERE lr.id = ?`
        )
        .get(result.lastInsertRowid);

      logAudit(db, req.user.id, 'SUBMIT_LEAVE', 'leave_request', row.id, {
        employee_id: targetEmpId,
        daysCount,
        leaveType: leaveType.code,
      });
      return row;
    });

    res.status(201).json({ request: created });
  });

  router.patch('/requests/:id/review', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision, review_notes = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approved or rejected' });
    }

    const updated = withTransaction(db, () => {
      const lr = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
      if (!lr) {
        const err = new Error('Leave request not found');
        err.status = 404;
        throw err;
      }
      if (lr.status !== 'pending') {
        const err = new Error(`Leave request is already ${lr.status}`);
        err.status = 400;
        throw err;
      }
      if (lr.employee_id === req.user.id && req.user.role !== 'admin') {
        const err = new Error('You cannot approve or reject your own leave request');
        err.status = 403;
        throw err;
      }

      const year = Number(lr.start_date.slice(0, 4));
      db.prepare(
        `UPDATE leave_requests
         SET status = ?, reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(decision, req.user.id, review_notes.trim() || null, id);

      if (decision === 'approved') {
        db.prepare(
          `UPDATE leave_balances
           SET pending = MAX(0, pending - ?), used = used + ?
           WHERE employee_id = ? AND leave_type_id = ? AND year = ?`
        ).run(lr.days_count, lr.days_count, lr.employee_id, lr.leave_type_id, year);
      } else {
        db.prepare(
          `UPDATE leave_balances
           SET pending = MAX(0, pending - ?)
           WHERE employee_id = ? AND leave_type_id = ? AND year = ?`
        ).run(lr.days_count, lr.employee_id, lr.leave_type_id, year);
      }

      logAudit(db, req.user.id, `LEAVE_${decision.toUpperCase()}`, 'leave_request', id, {
        employee_id: lr.employee_id,
        days_count: lr.days_count,
      });

      return db
        .prepare(
          `SELECT lr.*, lt.code AS leave_code, lt.name AS leave_type_name, lt.is_paid, lt.color,
                  (e.first_name || ' ' || e.last_name) AS employee_name,
                  (rev.first_name || ' ' || rev.last_name) AS reviewer_name
           FROM leave_requests lr
           JOIN leave_types lt ON lt.id = lr.leave_type_id
           JOIN employees e ON e.id = lr.employee_id
           LEFT JOIN employees rev ON rev.id = lr.reviewed_by
           WHERE lr.id = ?`
        )
        .get(id);
    });

    res.json({ request: updated });
  });

  router.patch('/requests/:id/cancel', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const updated = withTransaction(db, () => {
      const lr = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
      if (!lr) {
        const err = new Error('Leave request not found');
        err.status = 404;
        throw err;
      }
      if (!isPrivileged && lr.employee_id !== req.user.id) {
        const err = new Error('You can only cancel your own leave requests');
        err.status = 403;
        throw err;
      }
      if (lr.status !== 'pending') {
        const err = new Error('Only pending leave requests can be cancelled');
        err.status = 400;
        throw err;
      }

      const year = Number(lr.start_date.slice(0, 4));
      db.prepare(`UPDATE leave_requests SET status = 'cancelled' WHERE id = ?`).run(id);
      db.prepare(
        `UPDATE leave_balances SET pending = MAX(0, pending - ?)
         WHERE employee_id = ? AND leave_type_id = ? AND year = ?`
      ).run(lr.days_count, lr.employee_id, lr.leave_type_id, year);

      logAudit(db, req.user.id, 'CANCEL_LEAVE', 'leave_request', id);
      return db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
    });

    res.json({ request: updated });
  });

  return router;
}
