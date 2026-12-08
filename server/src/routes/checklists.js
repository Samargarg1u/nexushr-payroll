import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit, withTransaction } from '../db/database.js';

export const ONBOARDING_TEMPLATE = [
  { title: 'Verify government ID, PAN & bank account details', owner_role: 'hr' },
  { title: 'Issue work laptop, ID badge & corporate email', owner_role: 'it' },
  { title: 'Sign employment agreement & NDA', owner_role: 'employee' },
  { title: 'Complete shift schedule & leave policy briefing', owner_role: 'hr' },
];

export const OFFBOARDING_TEMPLATE = [
  { title: 'Collect company laptop, charger & access badge', owner_role: 'it' },
  { title: 'Revoke email, VPN & workspace system access', owner_role: 'it' },
  { title: 'Complete knowledge transfer & handover', owner_role: 'employee' },
  { title: 'Process Full & Final (F&F) settlement', owner_role: 'hr' },
];

export function createChecklistsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { employee_id, checklist_type } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('ec.employee_id = ?');
      params.push(req.user.id);
    } else if (employee_id) {
      clauses.push('ec.employee_id = ?');
      params.push(Number(employee_id));
    }
    if (checklist_type) {
      clauses.push('ec.checklist_type = ?');
      params.push(checklist_type);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const tasks = db
      .prepare(
        `SELECT ec.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                (c.first_name || ' ' || c.last_name) AS completed_by_name
         FROM employee_checklists ec
         JOIN employees e ON e.id = ec.employee_id
         LEFT JOIN employees c ON c.id = ec.completed_by
         ${where}
         ORDER BY ec.employee_id, ec.checklist_type, ec.is_completed ASC, ec.id ASC`
      )
      .all(...params);

    res.json({ tasks });
  });

  router.post('/generate', requireRole('admin', 'hr'), (req, res) => {
    const { employee_id, checklist_type = 'onboarding' } = req.body || {};
    if (!employee_id || !['onboarding', 'offboarding'].includes(checklist_type)) {
      return res.status(400).json({ error: 'employee_id and valid checklist_type are required' });
    }
    const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(Number(employee_id));
    if (!emp) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const template = checklist_type === 'offboarding' ? OFFBOARDING_TEMPLATE : ONBOARDING_TEMPLATE;
    const inserted = withTransaction(db, () => {
      const ins = db.prepare(
        'INSERT INTO employee_checklists (employee_id, checklist_type, task_title, owner_role) VALUES (?, ?, ?, ?)'
      );
      for (const t of template) {
        ins.run(Number(employee_id), checklist_type, t.title, t.owner_role);
      }
      logAudit(db, req.user.id, 'GENERATE_CHECKLIST', 'employee_checklist', Number(employee_id), { checklist_type });
      return db
        .prepare('SELECT * FROM employee_checklists WHERE employee_id = ? AND checklist_type = ? ORDER BY id DESC')
        .all(Number(employee_id), checklist_type);
    });

    res.status(201).json({ tasks: inserted });
  });

  router.post('/', requireRole('admin', 'hr'), (req, res) => {
    const { employee_id, checklist_type = 'onboarding', task_title, owner_role = 'hr' } = req.body || {};
    if (!employee_id || !task_title?.trim()) {
      return res.status(400).json({ error: 'employee_id and task_title are required' });
    }
    const resIns = db
      .prepare(
        'INSERT INTO employee_checklists (employee_id, checklist_type, task_title, owner_role) VALUES (?, ?, ?, ?)'
      )
      .run(Number(employee_id), checklist_type, String(task_title).trim(), owner_role);

    const task = db.prepare('SELECT * FROM employee_checklists WHERE id = ?').get(resIns.lastInsertRowid);
    logAudit(db, req.user.id, 'ADD_CHECKLIST_TASK', 'employee_checklist', task.id);
    res.status(201).json({ task });
  });

  router.patch('/:id/toggle', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const existing = db.prepare('SELECT * FROM employee_checklists WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Checklist task not found' });
    }
    if (!isPrivileged && existing.employee_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const nextDone = existing.is_completed ? 0 : 1;
    db.prepare(
      `UPDATE employee_checklists
       SET is_completed = ?, completed_by = ?, completed_at = ?
       WHERE id = ?`
    ).run(nextDone, nextDone ? req.user.id : null, nextDone ? new Date().toISOString() : null, id);

    const updated = db
      .prepare(
        `SELECT ec.*, (e.first_name || ' ' || e.last_name) AS employee_name,
                (c.first_name || ' ' || c.last_name) AS completed_by_name
         FROM employee_checklists ec
         JOIN employees e ON e.id = ec.employee_id
         LEFT JOIN employees c ON c.id = ec.completed_by
         WHERE ec.id = ?`
      )
      .get(id);
    res.json({ task: updated });
  });

  return router;
}
