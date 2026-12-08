import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { getMonthRange, pad2 } from '../utils/dates.js';
import { round2 } from '../services/payrollCalculator.js';
import { logAudit, withTransaction } from '../db/database.js';

function getTodayDateStr() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function getCurrentTimeStr() {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

function computeHours(clockIn, clockOut, standardShiftHours = 8.5) {
  if (!clockIn || !clockOut) return { hours: 0, overtime: 0 };
  const [inH, inM] = clockIn.split(':').map(Number);
  const [outH, outM] = clockOut.split(':').map(Number);
  const diffMins = outH * 60 + outM - (inH * 60 + inM);
  if (diffMins <= 0) return { hours: 0, overtime: 0 };
  const hours = round2(diffMins / 60);
  const overtime = round2(Math.max(0, hours - Number(standardShiftHours || 8.5)));
  return { hours, overtime };
}

function getStandardShiftHours(db) {
  const row = db.prepare('SELECT standard_shift_hours FROM company_settings WHERE id = 1').get();
  return Number(row?.standard_shift_hours || 8.5);
}

export function createAttendanceRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/today', (req, res) => {
    const today = req.query.date || getTodayDateStr();
    const myRecord = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(req.user.id, today);

    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    let teamSummary = null;
    if (isPrivileged) {
      const totalActive = db
        .prepare("SELECT COUNT(*) AS cnt FROM employees WHERE status != 'terminated'")
        .get().cnt;
      const records = db
        .prepare(
          `SELECT ar.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                  d.name AS department_name
           FROM attendance_records ar
           JOIN employees e ON e.id = ar.employee_id
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE ar.work_date = ?
           ORDER BY ar.clock_in`
        )
        .all(today);

      const onLeaveToday = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM leave_requests
           WHERE status = 'approved' AND ? BETWEEN start_date AND end_date`
        )
        .get(today).cnt;

      teamSummary = {
        date: today,
        total_active: totalActive,
        checked_in: records.filter((r) => r.status !== 'absent').length,
        remote: records.filter((r) => r.status === 'remote').length,
        late: records.filter((r) => r.status === 'late').length,
        on_leave: onLeaveToday,
        records,
      };
    }

    res.json({ today, myRecord: myRecord || null, teamSummary });
  });

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const year = Number(req.query.year) || 2026;
    const month = Number(req.query.month) || 12;
    const { startDate, endDate } = getMonthRange(year, month);

    const clauses = ['ar.work_date BETWEEN ? AND ?'];
    const params = [startDate, endDate];

    if (!isPrivileged) {
      clauses.push('ar.employee_id = ?');
      params.push(req.user.id);
    } else if (req.query.employee_id) {
      clauses.push('ar.employee_id = ?');
      params.push(Number(req.query.employee_id));
    }

    if (req.query.status) {
      clauses.push('ar.status = ?');
      params.push(req.query.status);
    }

    const records = db
      .prepare(
        `SELECT ar.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name
         FROM attendance_records ar
         JOIN employees e ON e.id = ar.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY ar.work_date DESC, e.id ASC`
      )
      .all(...params);

    res.json({ year, month, records });
  });

  router.post('/clock-in', (req, res) => {
    const workDate = req.body?.date || getTodayDateStr();
    const clockIn = req.body?.clock_in || getCurrentTimeStr();
    const isRemote = Boolean(req.body?.remote);
    const notes = req.body?.notes || null;

    const existing = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(req.user.id, workDate);

    if (existing) {
      return res.status(409).json({ error: `Already clocked in on ${workDate}` });
    }

    const [h, m] = clockIn.split(':').map(Number);
    const isLate = h > 9 || (h === 9 && m > 30);
    const status = isRemote ? 'remote' : isLate ? 'late' : 'present';

    const result = db
      .prepare(
        `INSERT INTO attendance_records (employee_id, work_date, clock_in, status, notes)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(req.user.id, workDate, clockIn, status, notes);

    const record = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(result.lastInsertRowid);
    logAudit(db, req.user.id, 'CLOCK_IN', 'attendance', record.id, { workDate, clockIn, status });
    res.status(201).json({ record });
  });

  router.post('/clock-out', (req, res) => {
    const workDate = req.body?.date || getTodayDateStr();
    const clockOut = req.body?.clock_out || getCurrentTimeStr();

    const existing = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(req.user.id, workDate);

    if (!existing) {
      return res.status(404).json({ error: `No clock-in record found for ${workDate}` });
    }
    if (existing.clock_out) {
      return res.status(409).json({ error: `Already clocked out on ${workDate}` });
    }

    const { hours, overtime } = computeHours(existing.clock_in, clockOut, getStandardShiftHours(db));
    db.prepare(
      `UPDATE attendance_records
       SET clock_out = ?, hours_worked = ?, overtime_hours = ?
       WHERE id = ?`
    ).run(clockOut, hours, overtime, existing.id);

    const record = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(existing.id);
    logAudit(db, req.user.id, 'CLOCK_OUT', 'attendance', record.id, { workDate, clockOut, hours, overtime });
    res.json({ record });
  });

  router.post('/mark', requireRole('admin', 'hr'), (req, res) => {
    const { employee_id, work_date, clock_in = '09:00', clock_out = '17:30', status = 'present', notes = null } =
      req.body || {};

    if (!employee_id || !work_date) {
      return res.status(400).json({ error: 'employee_id and work_date are required' });
    }
    if (!['present', 'late', 'half_day', 'absent', 'remote'].includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    let hours = Number(req.body?.hours_worked);
    let overtime = Number(req.body?.overtime_hours);

    const shiftHours = getStandardShiftHours(db);
    if (status === 'absent') {
      hours = 0;
      overtime = 0;
    } else if (Number.isNaN(hours)) {
      const computed = computeHours(clock_in, clock_out, shiftHours);
      hours = status === 'half_day' && computed.hours === 0 ? 4 : computed.hours;
      overtime = Number.isNaN(overtime) ? computed.overtime : overtime;
    } else if (Number.isNaN(overtime)) {
      overtime = round2(Math.max(0, hours - shiftHours));
    }

    db.prepare(
      `INSERT INTO attendance_records (employee_id, work_date, clock_in, clock_out, hours_worked, overtime_hours, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, work_date) DO UPDATE SET
         clock_in = excluded.clock_in,
         clock_out = excluded.clock_out,
         hours_worked = excluded.hours_worked,
         overtime_hours = excluded.overtime_hours,
         status = excluded.status,
         notes = excluded.notes`
    ).run(
      Number(employee_id),
      work_date,
      status === 'absent' ? null : clock_in,
      status === 'absent' ? null : clock_out,
      hours,
      overtime,
      status,
      notes
    );

    const record = db
      .prepare(
        `SELECT ar.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM attendance_records ar
         JOIN employees e ON e.id = ar.employee_id
         WHERE ar.employee_id = ? AND ar.work_date = ?`
      )
      .get(Number(employee_id), work_date);

    logAudit(db, req.user.id, 'MARK_ATTENDANCE', 'attendance', record.id, {
      employee_id,
      work_date,
      status,
    });
    res.json({ record });
  });

  router.post('/bulk', requireRole('admin', 'hr'), (req, res) => {
    const {
      work_date,
      department_id,
      clock_in = '09:00',
      clock_out = '17:30',
      status = 'present',
      notes = 'Bulk attendance update',
    } = req.body || {};

    if (!work_date) {
      return res.status(400).json({ error: 'work_date is required' });
    }
    if (!['present', 'late', 'half_day', 'absent', 'remote'].includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    const computed =
      status === 'absent'
        ? { hours: 0, overtime: 0 }
        : computeHours(clock_in, clock_out, getStandardShiftHours(db));
    const hours = status === 'half_day' && computed.hours === 0 ? 4 : computed.hours;
    const overtime = computed.overtime;

    const count = withTransaction(db, () => {
      const targetEmps = department_id
        ? db
            .prepare("SELECT id FROM employees WHERE status != 'terminated' AND department_id = ?")
            .all(Number(department_id))
        : db.prepare("SELECT id FROM employees WHERE status != 'terminated'").all();

      const upsert = db.prepare(
        `INSERT INTO attendance_records (employee_id, work_date, clock_in, clock_out, hours_worked, overtime_hours, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(employee_id, work_date) DO UPDATE SET
           clock_in = excluded.clock_in,
           clock_out = excluded.clock_out,
           hours_worked = excluded.hours_worked,
           overtime_hours = excluded.overtime_hours,
           status = excluded.status,
           notes = excluded.notes`
      );

      for (const emp of targetEmps) {
        upsert.run(
          emp.id,
          work_date,
          status === 'absent' ? null : clock_in,
          status === 'absent' ? null : clock_out,
          hours,
          overtime,
          status,
          notes
        );
      }

      logAudit(db, req.user.id, 'BULK_MARK_ATTENDANCE', 'attendance', null, {
        work_date,
        department_id: department_id || 'all',
        status,
        count: targetEmps.length,
      });
      return targetEmps.length;
    });

    res.json({ updatedCount: count, work_date, status });
  });

  return router;
}
