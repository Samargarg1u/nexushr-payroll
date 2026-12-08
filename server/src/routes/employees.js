import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit, withTransaction } from '../db/database.js';
import { ONBOARDING_TEMPLATE } from './checklists.js';

function sanitizeEmployee(emp, includeCompensation) {
  const copy = { ...emp };
  delete copy.password_hash;
  if (!includeCompensation) {
    delete copy.base_salary;
    delete copy.hra;
    delete copy.transport_allowance;
    delete copy.special_allowance;
    delete copy.pf_rate;
    delete copy.health_insurance;
    delete copy.bank_account_last4;
    delete copy.tax_id;
  }
  return copy;
}

export function createEmployeesRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/departments', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const rows = db
      .prepare(
        `SELECT d.*,
                COUNT(CASE WHEN e.status != 'terminated' THEN 1 END) AS headcount,
                COALESCE(SUM(CASE WHEN e.status != 'terminated' THEN (e.base_salary + e.hra + e.transport_allowance + e.special_allowance) ELSE 0 END), 0) AS monthly_payroll_base
         FROM departments d
         LEFT JOIN employees e ON e.department_id = d.id
         GROUP BY d.id
         ORDER BY d.name`
      )
      .all();

    const departments = rows.map((d) =>
      isPrivileged ? d : { id: d.id, name: d.name, code: d.code, headcount: d.headcount }
    );
    res.json({ departments });
  });

  router.post('/departments', requireRole('admin', 'hr'), (req, res) => {
    const { name, code } = req.body || {};
    if (!name || !code) {
      return res.status(400).json({ error: 'Department name and code are required' });
    }
    try {
      const result = db
        .prepare('INSERT INTO departments (name, code) VALUES (?, ?)')
        .run(String(name).trim(), String(code).trim().toUpperCase());
      const dept = db.prepare('SELECT * FROM departments WHERE id = ?').get(result.lastInsertRowid);
      logAudit(db, req.user.id, 'CREATE_DEPARTMENT', 'department', dept.id, dept);
      res.status(201).json({ department: dept });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'Department name or code already exists' });
      }
      throw err;
    }
  });

  router.get('/', (req, res) => {
    const { search = '', department_id, status, role } = req.query;
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const clauses = [];
    const params = [];

    if (search) {
      clauses.push(
        `(LOWER(e.first_name || ' ' || e.last_name) LIKE ? OR LOWER(e.email) LIKE ? OR LOWER(e.employee_code) LIKE ? OR LOWER(e.designation) LIKE ?)`
      );
      const q = `%${String(search).toLowerCase()}%`;
      params.push(q, q, q, q);
    }
    if (department_id) {
      clauses.push('e.department_id = ?');
      params.push(Number(department_id));
    }
    if (status) {
      clauses.push('e.status = ?');
      params.push(status);
    }
    if (role) {
      clauses.push('e.role = ?');
      params.push(role);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT e.*, d.name AS department_name, d.code AS department_code,
                (m.first_name || ' ' || m.last_name) AS manager_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees m ON m.id = e.manager_id
         ${where}
         ORDER BY e.id`
      )
      .all(...params);

    const employees = rows.map((row) =>
      sanitizeEmployee(row, isPrivileged || row.id === req.user.id)
    );
    res.json({ employees });
  });

  router.get('/org-chart', (_req, res) => {
    const nodes = db
      .prepare(
        `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.designation, e.role,
                e.manager_id, e.shift_name, e.status, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.status != 'terminated'
         ORDER BY CASE e.role WHEN 'admin' THEN 0 WHEN 'hr' THEN 1 ELSE 2 END, e.id`
      )
      .all();
    res.json({ nodes });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const row = db
      .prepare(
        `SELECT e.*, d.name AS department_name, d.code AS department_code,
                (m.first_name || ' ' || m.last_name) AS manager_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees m ON m.id = e.manager_id
         WHERE e.id = ?`
      )
      .get(id);

    if (!row) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    res.json({ employee: sanitizeEmployee(row, isPrivileged || row.id === req.user.id) });
  });

  router.post('/', requireRole('admin', 'hr'), (req, res) => {
    const body = req.body || {};
    const required = ['first_name', 'last_name', 'email', 'designation', 'department_id', 'join_date', 'base_salary', 'password'];
    for (const field of required) {
      if (body[field] === undefined || body[field] === null || body[field] === '') {
        return res.status(400).json({ error: `Missing required field: ${field}` });
      }
    }
    if (String(body.password).length < 6) {
      return res.status(400).json({ error: 'Initial password must be at least 6 characters' });
    }

    const role = body.role || 'employee';
    if (role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only admins can assign the admin role' });
    }

    try {
      const created = withTransaction(db, () => {
        let code = body.employee_code?.trim();
        if (!code) {
          const maxRow = db.prepare('SELECT MAX(id) AS maxId FROM employees').get();
          const nextNum = (maxRow?.maxId || 0) + 1;
          code = `EMP-${String(nextNum).padStart(3, '0')}`;
        }

        const passwordHash = bcrypt.hashSync(String(body.password), 10);
        const result = db
          .prepare(
            `INSERT INTO employees (
              employee_code, first_name, last_name, email, password_hash, role,
              department_id, designation, manager_id, employment_type, status,
              join_date, date_of_birth, phone, bank_account_last4, tax_id, shift_name,
              base_salary, hra, transport_allowance, special_allowance, pf_rate, health_insurance
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            String(body.first_name).trim(),
            String(body.last_name).trim(),
            String(body.email).trim().toLowerCase(),
            passwordHash,
            role,
            Number(body.department_id),
            String(body.designation).trim(),
            body.manager_id ? Number(body.manager_id) : null,
            body.employment_type || 'full_time',
            body.status || 'active',
            body.join_date,
            body.date_of_birth || null,
            body.phone || null,
            body.bank_account_last4 || null,
            body.tax_id || null,
            body.shift_name || 'General (09:00-17:30)',
            Number(body.base_salary),
            Number(body.hra || 0),
            Number(body.transport_allowance || 0),
            Number(body.special_allowance || 0),
            body.pf_rate !== undefined ? Number(body.pf_rate) : 0.12,
            body.health_insurance !== undefined ? Number(body.health_insurance) : 150
          );

        const newId = Number(result.lastInsertRowid);
        const year = Number(String(body.join_date).slice(0, 4)) || new Date().getFullYear();
        const leaveTypes = db.prepare('SELECT * FROM leave_types').all();
        const insertBal = db.prepare(
          'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
        );
        for (const lt of leaveTypes) {
          insertBal.run(newId, lt.id, year, lt.annual_quota);
          if (year !== 2026) {
            insertBal.run(newId, lt.id, 2026, lt.annual_quota);
          }
        }

        const insertChecklist = db.prepare(
          'INSERT INTO employee_checklists (employee_id, checklist_type, task_title, owner_role) VALUES (?, ?, ?, ?)'
        );
        for (const t of ONBOARDING_TEMPLATE) {
          insertChecklist.run(newId, 'onboarding', t.title, t.owner_role);
        }

        const emp = db
          .prepare(
            `SELECT e.*, d.name AS department_name, d.code AS department_code
             FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`
          )
          .get(newId);
        logAudit(db, req.user.id, 'CREATE_EMPLOYEE', 'employee', newId, { employee_code: code, email: emp.email });
        return sanitizeEmployee(emp, true);
      });

      res.status(201).json({ employee: created });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'Employee email or code already exists' });
      }
      throw err;
    }
  });

  router.put('/:id', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (existing.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only an Admin can modify an Admin profile or compensation' });
    }

    const body = req.body || {};
    if (body.role && body.role !== existing.role && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only admins can change employee roles' });
    }
    const isPrimaryAdmin = existing.employee_code === 'EMP-001' && existing.role === 'admin';
    if (
      isPrimaryAdmin &&
      body.email !== undefined &&
      String(body.email).trim().toLowerCase() !== existing.email.toLowerCase()
    ) {
      return res.status(403).json({ error: 'Primary Admin email is fixed and cannot be changed' });
    }
    if (isPrimaryAdmin && body.role !== undefined && body.role !== 'admin') {
      return res.status(403).json({ error: 'Primary Admin role is locked and cannot be changed' });
    }

    try {
      const nextBase = body.base_salary !== undefined ? Number(body.base_salary) : existing.base_salary;
      const nextHra = body.hra !== undefined ? Number(body.hra) : existing.hra;
      const nextTrans = body.transport_allowance !== undefined ? Number(body.transport_allowance) : existing.transport_allowance;
      const nextSpec = body.special_allowance !== undefined ? Number(body.special_allowance) : existing.special_allowance;

      const oldGross = existing.base_salary + existing.hra + existing.transport_allowance + existing.special_allowance;
      const newGross = nextBase + nextHra + nextTrans + nextSpec;

      db.prepare(
        `UPDATE employees SET
          first_name = ?,
          last_name = ?,
          email = ?,
          role = ?,
          department_id = ?,
          designation = ?,
          manager_id = ?,
          employment_type = ?,
          status = ?,
          join_date = ?,
          date_of_birth = ?,
          phone = ?,
          bank_account_last4 = ?,
          tax_id = ?,
          shift_name = ?,
          base_salary = ?,
          hra = ?,
          transport_allowance = ?,
          special_allowance = ?,
          pf_rate = ?,
          health_insurance = ?,
          updated_at = datetime('now')
        WHERE id = ?`
      ).run(
        body.first_name ?? existing.first_name,
        body.last_name ?? existing.last_name,
        body.email ? String(body.email).trim().toLowerCase() : existing.email,
        body.role ?? existing.role,
        body.department_id !== undefined ? Number(body.department_id) : existing.department_id,
        body.designation ?? existing.designation,
        body.manager_id !== undefined ? (body.manager_id ? Number(body.manager_id) : null) : existing.manager_id,
        body.employment_type ?? existing.employment_type,
        body.status ?? existing.status,
        body.join_date ?? existing.join_date,
        body.date_of_birth !== undefined ? (body.date_of_birth || null) : existing.date_of_birth,
        body.phone !== undefined ? body.phone : existing.phone,
        body.bank_account_last4 !== undefined ? body.bank_account_last4 : existing.bank_account_last4,
        body.tax_id !== undefined ? body.tax_id : existing.tax_id,
        body.shift_name ?? existing.shift_name ?? 'General (09:00-17:30)',
        nextBase,
        nextHra,
        nextTrans,
        nextSpec,
        body.pf_rate !== undefined ? Number(body.pf_rate) : existing.pf_rate,
        body.health_insurance !== undefined ? Number(body.health_insurance) : existing.health_insurance,
        id
      );

      if (Math.abs(newGross - oldGross) > 0.001 || Math.abs(nextBase - existing.base_salary) > 0.001) {
        const hikePct = oldGross > 0 ? Math.round(((newGross - oldGross) / oldGross) * 10000) / 100 : 0;
        db.prepare(
          `INSERT INTO salary_revisions (
            employee_id, old_base, new_base, old_gross, new_gross, hike_percent, effective_date, reason, changed_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          existing.base_salary,
          nextBase,
          oldGross,
          newGross,
          hikePct,
          body.revision_effective_date || new Date().toISOString().slice(0, 10),
          body.revision_reason || 'Compensation revision',
          req.user.id
        );
      }

      const updated = db
        .prepare(
          `SELECT e.*, d.name AS department_name, d.code AS department_code
           FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`
        )
        .get(id);
      logAudit(db, req.user.id, 'UPDATE_EMPLOYEE', 'employee', id, { fields: Object.keys(body) });
      res.json({ employee: sanitizeEmployee(updated, true) });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'Email already in use by another employee' });
      }
      throw err;
    }
  });

  router.get('/:id/revisions', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    if (!isPrivileged && req.user.id !== id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const employee = db
      .prepare(
        `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.designation, e.join_date,
                d.name AS department_name
         FROM employees e LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.id = ?`
      )
      .get(id);
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    const revisions = db
      .prepare(
        `SELECT sr.*, (c.first_name || ' ' || c.last_name) AS changed_by_name
         FROM salary_revisions sr
         LEFT JOIN employees c ON c.id = sr.changed_by
         WHERE sr.employee_id = ?
         ORDER BY sr.id DESC`
      )
      .all(id);
    res.json({ employee, revisions });
  });

  router.patch('/:id/status', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['active', 'on_leave', 'terminated'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    if (id === req.user.id && status === 'terminated') {
      return res.status(400).json({ error: 'You cannot terminate your own account' });
    }
    const existing = db.prepare('SELECT id, role, employee_code FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (existing.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only an Admin can change an Admin account status' });
    }
    if (existing.employee_code === 'EMP-001' && existing.role === 'admin' && status === 'terminated') {
      return res.status(403).json({ error: 'Primary Admin account cannot be terminated' });
    }
    db.prepare(`UPDATE employees SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, id);
    logAudit(db, req.user.id, 'UPDATE_EMPLOYEE_STATUS', 'employee', id, { status });
    res.json({ id, status });
  });

  router.post('/:id/reset-password', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    const existing = db.prepare('SELECT id, role, email FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (existing.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only an Admin can reset an Admin password' });
    }
    const hash = bcrypt.hashSync(String(newPassword), 10);
    db.prepare(`UPDATE employees SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(hash, id);
    logAudit(db, req.user.id, 'RESET_PASSWORD', 'employee', id, { targetEmail: existing.email });
    res.json({ message: 'Employee password has been reset' });
  });

  return router;
}
