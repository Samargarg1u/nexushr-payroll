import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { signToken, createAuthMiddleware } from '../middleware/auth.js';
import { logAudit, withTransaction } from '../db/database.js';
import { ensureCoreDefaults } from '../db/seed.js';

const FIXED_ADMIN_EMAIL = (process.env.FIXED_ADMIN_EMAIL || 'admin@payflow.io').trim().toLowerCase();

export function createAuthRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/setup-status', (_req, res) => {
    ensureCoreDefaults(db);
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
    const departments = db.prepare('SELECT id, name, code FROM departments ORDER BY name').all();
    res.json({ needsSetup: count === 0, departments, fixedAdminEmail: FIXED_ADMIN_EMAIL });
  });

  router.post('/setup', (req, res) => {
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
    if (count > 0) {
      return res.status(409).json({ error: 'Workspace is already initialized. Please sign in.' });
    }

    const {
      first_name,
      last_name,
      password,
      designation = 'CEO',
      department_id,
      join_date,
      base_salary = 6000,
    } = req.body || {};

    if (!first_name?.trim() || !last_name?.trim() || !password) {
      return res.status(400).json({ error: 'First name, last name, and password are required' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters' });
    }

    ensureCoreDefaults(db);
    const fallbackDept = db.prepare('SELECT id FROM departments ORDER BY id LIMIT 1').get();
    const deptId = department_id ? Number(department_id) : fallbackDept?.id;
    const effectiveJoinDate = join_date || new Date().toISOString().slice(0, 10);
    const year = Number(effectiveJoinDate.slice(0, 4)) || new Date().getFullYear();

    const createdUser = withTransaction(db, () => {
      const passwordHash = bcrypt.hashSync(String(password), 10);
      const result = db
        .prepare(
          `INSERT INTO employees (
            employee_code, first_name, last_name, email, password_hash, role,
            department_id, designation, employment_type, status, join_date,
            base_salary, hra, transport_allowance, special_allowance, pf_rate, health_insurance
          ) VALUES ('EMP-001', ?, ?, ?, ?, 'admin', ?, ?, 'full_time', 'active', ?, ?, 0, 0, 0, 0.12, 150)`
        )
        .run(
          String(first_name).trim(),
          String(last_name).trim(),
          FIXED_ADMIN_EMAIL,
          passwordHash,
          deptId,
          String(designation).trim(),
          effectiveJoinDate,
          Number(base_salary) || 0
        );

      const newId = Number(result.lastInsertRowid);
      const leaveTypes = db.prepare('SELECT * FROM leave_types').all();
      const insertBal = db.prepare(
        'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
      );
      for (const lt of leaveTypes) {
        insertBal.run(newId, lt.id, year, lt.annual_quota);
      }

      const emp = db
        .prepare(
          `SELECT e.*, d.name AS department_name, d.code AS department_code
           FROM employees e
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE e.id = ?`
        )
        .get(newId);
      logAudit(db, newId, 'WORKSPACE_SETUP', 'employee', newId, { email: emp.email });
      return emp;
    });

    const token = signToken(createdUser);
    const safeUser = { ...createdUser };
    delete safeUser.password_hash;
    res.status(201).json({ token, user: safeUser });
  });

  router.post('/register', (req, res) => {
    const {
      first_name,
      last_name,
      email,
      password,
      designation = 'Employee',
      department_id,
    } = req.body || {};

    if (!first_name?.trim() || !last_name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ error: 'First name, last name, email, and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    ensureCoreDefaults(db);
    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM employees WHERE LOWER(email) = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const fallbackDept = db.prepare('SELECT id FROM departments ORDER BY id LIMIT 1').get();
    const deptId = department_id ? Number(department_id) : fallbackDept?.id;
    const joinDate = new Date().toISOString().slice(0, 10);
    const year = Number(joinDate.slice(0, 4)) || new Date().getFullYear();

    const createdUser = withTransaction(db, () => {
      const maxRow = db.prepare('SELECT MAX(id) AS maxId FROM employees').get();
      const nextNum = (maxRow?.maxId || 0) + 1;
      const code = `EMP-${String(nextNum).padStart(3, '0')}`;
      const passwordHash = bcrypt.hashSync(String(password), 10);

      const result = db
        .prepare(
          `INSERT INTO employees (
            employee_code, first_name, last_name, email, password_hash, role,
            department_id, designation, employment_type, status, join_date,
            base_salary, hra, transport_allowance, special_allowance, pf_rate, health_insurance
          ) VALUES (?, ?, ?, ?, ?, 'employee', ?, ?, 'full_time', 'active', ?, 0, 0, 0, 0, 0.12, 150)`
        )
        .run(
          code,
          String(first_name).trim(),
          String(last_name).trim(),
          normalizedEmail,
          passwordHash,
          deptId,
          String(designation).trim() || 'Employee',
          joinDate
        );

      const newId = Number(result.lastInsertRowid);
      const leaveTypes = db.prepare('SELECT * FROM leave_types').all();
      const insertBal = db.prepare(
        'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
      );
      for (const lt of leaveTypes) {
        insertBal.run(newId, lt.id, year, lt.annual_quota);
      }

      const emp = db
        .prepare(
          `SELECT e.*, d.name AS department_name, d.code AS department_code
           FROM employees e
           LEFT JOIN departments d ON d.id = e.department_id
           WHERE e.id = ?`
        )
        .get(newId);
      logAudit(db, newId, 'SELF_REGISTER', 'employee', newId, { email: emp.email });
      return emp;
    });

    const token = signToken(createdUser);
    const safeUser = { ...createdUser };
    delete safeUser.password_hash;
    res.status(201).json({ token, user: safeUser });
  });

  router.post('/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const employee = db
      .prepare(
        `SELECT e.*, d.name AS department_name, d.code AS department_code
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE LOWER(e.email) = LOWER(?)`
      )
      .get(String(email).trim());

    if (!employee || !bcrypt.compareSync(String(password), employee.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (employee.status === 'terminated') {
      return res.status(403).json({ error: 'Account has been deactivated' });
    }

    const token = signToken(employee);
    const safeUser = { ...employee };
    delete safeUser.password_hash;

    logAudit(db, employee.id, 'LOGIN', 'employee', employee.id, { email: employee.email });
    res.json({ token, user: safeUser });
  });

  router.get('/me', requireAuth, (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const balances = db
      .prepare(
        `SELECT lb.*, lt.code, lt.name, lt.is_paid, lt.color,
                (lb.allocated - lb.used - lb.pending) AS available
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lb.year = ?
         ORDER BY lt.id`
      )
      .all(req.user.id, year);

    res.json({ user: req.user, balances });
  });

  router.post('/change-password', requireAuth, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required' });
    }
    const emp = db.prepare('SELECT id, password_hash FROM employees WHERE id = ?').get(req.user.id);
    if (!emp || !bcrypt.compareSync(String(currentPassword), emp.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }
    const newHash = bcrypt.hashSync(String(newPassword), 10);
    db.prepare(`UPDATE employees SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
      newHash,
      req.user.id
    );
    logAudit(db, req.user.id, 'CHANGE_PASSWORD', 'employee', req.user.id);
    res.json({ message: 'Password updated successfully' });
  });

  router.put('/profile', requireAuth, (req, res) => {
    const { phone, bank_account_last4, tax_id } = req.body || {};
    const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    db.prepare(
      `UPDATE employees
       SET phone = ?, bank_account_last4 = ?, tax_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      phone !== undefined ? (String(phone).trim() || null) : existing.phone,
      bank_account_last4 !== undefined
        ? (String(bank_account_last4).trim().slice(0, 4) || null)
        : existing.bank_account_last4,
      tax_id !== undefined ? (String(tax_id).trim() || null) : existing.tax_id,
      req.user.id
    );

    const updated = db
      .prepare(
        `SELECT e.*, d.name AS department_name, d.code AS department_code,
                (m.first_name || ' ' || m.last_name) AS manager_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees m ON m.id = e.manager_id
         WHERE e.id = ?`
      )
      .get(req.user.id);
    delete updated.password_hash;

    logAudit(db, req.user.id, 'UPDATE_SELF_PROFILE', 'employee', req.user.id);
    res.json({ user: updated });
  });

  return router;
}
