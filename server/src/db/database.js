import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/payroll.db');

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_code TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'hr', 'employee')) DEFAULT 'employee',
  department_id INTEGER REFERENCES departments(id),
  designation TEXT NOT NULL,
  manager_id INTEGER REFERENCES employees(id),
  employment_type TEXT NOT NULL CHECK(employment_type IN ('full_time', 'part_time', 'contract')) DEFAULT 'full_time',
  status TEXT NOT NULL CHECK(status IN ('active', 'on_leave', 'terminated')) DEFAULT 'active',
  join_date TEXT NOT NULL,
  phone TEXT,
  bank_account_last4 TEXT,
  tax_id TEXT,
  base_salary REAL NOT NULL CHECK(base_salary >= 0),
  hra REAL NOT NULL DEFAULT 0 CHECK(hra >= 0),
  transport_allowance REAL NOT NULL DEFAULT 0 CHECK(transport_allowance >= 0),
  special_allowance REAL NOT NULL DEFAULT 0 CHECK(special_allowance >= 0),
  pf_rate REAL NOT NULL DEFAULT 0.12 CHECK(pf_rate >= 0 AND pf_rate <= 0.5),
  health_insurance REAL NOT NULL DEFAULT 150 CHECK(health_insurance >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leave_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  annual_quota REAL NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 1,
  color TEXT NOT NULL DEFAULT '#4f46e5'
);

CREATE TABLE IF NOT EXISTS leave_balances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id INTEGER NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  allocated REAL NOT NULL DEFAULT 0,
  used REAL NOT NULL DEFAULT 0,
  pending REAL NOT NULL DEFAULT 0,
  UNIQUE(employee_id, leave_type_id, year)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id INTEGER NOT NULL REFERENCES leave_types(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days_count REAL NOT NULL CHECK(days_count > 0),
  is_half_day INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')) DEFAULT 'pending',
  reviewed_by INTEGER REFERENCES employees(id),
  review_notes TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS company_holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  holiday_date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  clock_in TEXT,
  clock_out TEXT,
  hours_worked REAL NOT NULL DEFAULT 0,
  overtime_hours REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('present', 'late', 'half_day', 'absent', 'remote')) DEFAULT 'present',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(employee_id, work_date)
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12),
  year INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft', 'finalized', 'paid')) DEFAULT 'draft',
  working_days INTEGER NOT NULL,
  total_gross REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL DEFAULT 0,
  total_net REAL NOT NULL DEFAULT 0,
  employee_count INTEGER NOT NULL DEFAULT 0,
  generated_by INTEGER REFERENCES employees(id),
  finalized_by INTEGER REFERENCES employees(id),
  finalized_at TEXT,
  paid_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(month, year)
);

CREATE TABLE IF NOT EXISTS payroll_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payroll_run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  working_days INTEGER NOT NULL,
  present_days REAL NOT NULL,
  paid_leave_days REAL NOT NULL,
  lop_days REAL NOT NULL,
  overtime_hours REAL NOT NULL DEFAULT 0,
  base_salary REAL NOT NULL,
  hra REAL NOT NULL,
  transport_allowance REAL NOT NULL,
  special_allowance REAL NOT NULL,
  overtime_pay REAL NOT NULL DEFAULT 0,
  bonus REAL NOT NULL DEFAULT 0,
  reimbursement_pay REAL NOT NULL DEFAULT 0,
  gross_salary REAL NOT NULL,
  lop_deduction REAL NOT NULL DEFAULT 0,
  pf_deduction REAL NOT NULL DEFAULT 0,
  tax_deduction REAL NOT NULL DEFAULT 0,
  professional_tax REAL NOT NULL DEFAULT 0,
  insurance_deduction REAL NOT NULL DEFAULT 0,
  advance_deduction REAL NOT NULL DEFAULT 0,
  other_deductions REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL,
  net_pay REAL NOT NULL,
  adjustment_notes TEXT,
  UNIQUE(payroll_run_id, employee_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES employees(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reimbursements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('travel', 'medical', 'equipment', 'meal', 'other')) DEFAULT 'other',
  expense_date TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount > 0),
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'paid')) DEFAULT 'pending',
  payroll_run_id INTEGER REFERENCES payroll_runs(id),
  reviewed_by INTEGER REFERENCES employees(id),
  review_notes TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS company_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  app_name TEXT NOT NULL DEFAULT 'NexusHR',
  company_legal_name TEXT NOT NULL DEFAULT 'NexusHR Systems Inc.',
  tagline TEXT NOT NULL DEFAULT 'Workforce, Payroll & Leave Suite',
  logo_data_url TEXT,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  standard_shift_hours REAL NOT NULL DEFAULT 8.5,
  overtime_multiplier REAL NOT NULL DEFAULT 1.5,
  support_email TEXT NOT NULL DEFAULT 'support@nexushr.io',
  support_phone TEXT NOT NULL DEFAULT '+1-800-555-0199',
  workweek_type TEXT NOT NULL DEFAULT 'mon_fri',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('normal', 'important', 'urgent')) DEFAULT 'normal',
  pinned INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS salary_advances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  amount REAL NOT NULL CHECK(amount > 0),
  monthly_emi REAL NOT NULL CHECK(monthly_emi > 0),
  remaining_balance REAL NOT NULL CHECK(remaining_balance >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'completed')) DEFAULT 'pending',
  approved_by INTEGER REFERENCES employees(id),
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS advance_repayments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  advance_id INTEGER NOT NULL REFERENCES salary_advances(id) ON DELETE CASCADE,
  payroll_run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  amount_deducted REAL NOT NULL CHECK(amount_deducted > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(advance_id, payroll_run_id)
);

CREATE TABLE IF NOT EXISTS salary_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  old_base REAL NOT NULL,
  new_base REAL NOT NULL,
  old_gross REAL NOT NULL,
  new_gross REAL NOT NULL,
  hike_percent REAL NOT NULL DEFAULT 0,
  effective_date TEXT NOT NULL,
  reason TEXT,
  changed_by INTEGER REFERENCES employees(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employee_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK(doc_type IN ('id_proof', 'pan_tax', 'offer_letter', 'bank_proof', 'other')) DEFAULT 'other',
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_data_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'verified', 'rejected')) DEFAULT 'pending',
  verified_by INTEGER REFERENCES employees(id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_code TEXT NOT NULL UNIQUE,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('payroll', 'leave', 'attendance', 'account', 'technical', 'other')) DEFAULT 'other',
  priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high', 'urgent')) DEFAULT 'medium',
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
  assigned_to INTEGER REFERENCES employees(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'employee',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS company_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_tag TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('laptop', 'monitor', 'phone', 'badge', 'accessory')) DEFAULT 'laptop',
  serial_number TEXT,
  assigned_to INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  assigned_date TEXT,
  status TEXT NOT NULL CHECK(status IN ('available', 'assigned', 'maintenance', 'retired')) DEFAULT 'available',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employee_checklists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  checklist_type TEXT NOT NULL CHECK(checklist_type IN ('onboarding', 'offboarding')) DEFAULT 'onboarding',
  task_title TEXT NOT NULL,
  owner_role TEXT NOT NULL CHECK(owner_role IN ('hr', 'it', 'employee')) DEFAULT 'hr',
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_by INTEGER REFERENCES employees(id),
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fnf_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  last_working_date TEXT NOT NULL,
  final_month_days REAL NOT NULL DEFAULT 0,
  prorated_salary REAL NOT NULL DEFAULT 0,
  leave_encashment_days REAL NOT NULL DEFAULT 0,
  leave_encashment_amount REAL NOT NULL DEFAULT 0,
  pending_reimbursements REAL NOT NULL DEFAULT 0,
  advance_recovery REAL NOT NULL DEFAULT 0,
  other_adjustments REAL NOT NULL DEFAULT 0,
  net_settlement REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('draft', 'finalized', 'paid')) DEFAULT 'draft',
  notes TEXT,
  created_by INTEGER REFERENCES employees(id),
  finalized_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS performance_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  review_period TEXT NOT NULL,
  goal_title TEXT NOT NULL,
  goal_description TEXT,
  self_rating INTEGER CHECK(self_rating BETWEEN 1 AND 5),
  self_comments TEXT,
  manager_rating INTEGER CHECK(manager_rating BETWEEN 1 AND 5),
  manager_comments TEXT,
  status TEXT NOT NULL CHECK(status IN ('active', 'self_submitted', 'completed')) DEFAULT 'active',
  reviewer_id INTEGER REFERENCES employees(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tax_declarations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  tax_year INTEGER NOT NULL,
  regime TEXT NOT NULL CHECK(regime IN ('new', 'old')) DEFAULT 'new',
  sec_80c REAL NOT NULL DEFAULT 0 CHECK(sec_80c >= 0),
  sec_80d REAL NOT NULL DEFAULT 0 CHECK(sec_80d >= 0),
  hra_exemption REAL NOT NULL DEFAULT 0 CHECK(hra_exemption >= 0),
  other_exemptions REAL NOT NULL DEFAULT 0 CHECK(other_exemptions >= 0),
  notes TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'verified', 'rejected')) DEFAULT 'pending',
  reviewed_by INTEGER REFERENCES employees(id),
  reviewed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(employee_id, tax_year)
);

CREATE TABLE IF NOT EXISTS shift_rosters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_name TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  notes TEXT,
  assigned_by INTEGER REFERENCES employees(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shift_change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  requested_shift TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  reviewed_by INTEGER REFERENCES employees(id),
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS company_policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('hr', 'leave', 'security', 'conduct', 'payroll')) DEFAULT 'hr',
  version TEXT NOT NULL DEFAULT '1.0',
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  requires_ack INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES employees(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS policy_acknowledgments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_id INTEGER NOT NULL REFERENCES company_policies(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  acknowledged_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(policy_id, employee_id)
);

CREATE TABLE IF NOT EXISTS comp_off_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  worked_date TEXT NOT NULL,
  days_requested REAL NOT NULL DEFAULT 1 CHECK(days_requested IN (0.5, 1)),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  reviewed_by INTEGER REFERENCES employees(id),
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(employee_id, worked_date)
);
`;

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function createDatabase(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);
  ensureColumn(db, 'employees', 'shift_name', "TEXT NOT NULL DEFAULT 'General (09:00-17:30)'");
  ensureColumn(db, 'employees', 'date_of_birth', 'TEXT');
  ensureColumn(db, 'payroll_items', 'reimbursement_pay', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'payroll_items', 'advance_deduction', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'company_settings', 'currency_code', "TEXT NOT NULL DEFAULT 'INR'");
  ensureColumn(db, 'company_settings', 'standard_shift_hours', 'REAL NOT NULL DEFAULT 8.5');
  ensureColumn(db, 'company_settings', 'overtime_multiplier', 'REAL NOT NULL DEFAULT 1.5');
  ensureColumn(db, 'company_settings', 'support_email', "TEXT NOT NULL DEFAULT 'support@nexushr.io'");
  ensureColumn(db, 'company_settings', 'support_phone', "TEXT NOT NULL DEFAULT '+1-800-555-0199'");
  ensureColumn(db, 'company_settings', 'workweek_type', "TEXT NOT NULL DEFAULT 'mon_fri'");
  ensureColumn(
    db,
    'company_settings',
    'tax_slabs_json',
    `'[{"upto":30000,"rate":0},{"upto":60000,"rate":0.1},{"upto":100000,"rate":0.2},{"upto":null,"rate":0.3}]'`
  );
  ensureColumn(db, 'company_settings', 'pt_threshold', 'REAL NOT NULL DEFAULT 2500');
  ensureColumn(db, 'company_settings', 'pt_amount', 'REAL NOT NULL DEFAULT 25');
  return db;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function logAudit(db, actorId, action, entityType, entityId = null, details = null) {
  db.prepare(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?)`
  ).run(actorId, action, entityType, entityId, details ? JSON.stringify(details) : null);
}
