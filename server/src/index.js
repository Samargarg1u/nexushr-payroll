import bcrypt from 'bcryptjs';
import { createDatabase, withTransaction } from './db/database.js';
import { ensureCoreDefaults, ensureSeeded } from './db/seed.js';
import { createApp } from './app.js';

function bootstrapFromEnv(db) {
  const count = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
  if (count > 0) return;

  if (process.env.SEED_DEMO === 'true') {
    ensureSeeded(db);
    return;
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || String(adminPassword).length < 8) return;

  const adminEmail = (process.env.FIXED_ADMIN_EMAIL || 'admin@payflow.io').trim().toLowerCase();
  const firstName = (process.env.ADMIN_FIRST_NAME || 'Admin').trim();
  const lastName = (process.env.ADMIN_LAST_NAME || 'User').trim();
  const designation = (process.env.ADMIN_DESIGNATION || 'CEO').trim();

  withTransaction(db, () => {
    const dept = db.prepare('SELECT id FROM departments ORDER BY id LIMIT 1').get();
    const joinDate = new Date().toISOString().slice(0, 10);
    const year = Number(joinDate.slice(0, 4)) || new Date().getFullYear();
    const hash = bcrypt.hashSync(String(adminPassword), 10);

    const res = db
      .prepare(
        `INSERT INTO employees (
          employee_code, first_name, last_name, email, password_hash, role,
          department_id, designation, employment_type, status, join_date,
          base_salary, hra, transport_allowance, special_allowance, pf_rate, health_insurance
        ) VALUES ('EMP-001', ?, ?, ?, ?, 'admin', ?, ?, 'full_time', 'active', ?, 6000, 0, 0, 0, 0.12, 150)`
      )
      .run(firstName, lastName, adminEmail, hash, dept?.id || null, designation, joinDate);

    const newId = Number(res.lastInsertRowid);
    const leaveTypes = db.prepare('SELECT id, annual_quota FROM leave_types').all();
    const insertBal = db.prepare(
      'INSERT OR IGNORE INTO leave_balances (employee_id, leave_type_id, year, allocated, used, pending) VALUES (?, ?, ?, ?, 0, 0)'
    );
    for (const lt of leaveTypes) {
      insertBal.run(newId, lt.id, year, lt.annual_quota);
    }
  });
}

const PORT = Number(process.env.PORT) || 4001;
const db = createDatabase();
ensureCoreDefaults(db);
bootstrapFromEnv(db);

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(`PayFlow HR Server listening on http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});
