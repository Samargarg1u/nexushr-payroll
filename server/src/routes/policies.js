import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

const VALID_CATEGORIES = ['hr', 'leave', 'security', 'conduct', 'payroll'];

export function createPoliciesRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const totalActive = db.prepare("SELECT COUNT(*) AS cnt FROM employees WHERE status != 'terminated'").get().cnt;

    const rows = db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM policy_acknowledgments pa WHERE pa.policy_id = p.id) AS ack_count,
                EXISTS(SELECT 1 FROM policy_acknowledgments pa WHERE pa.policy_id = p.id AND pa.employee_id = ?) AS acknowledged_by_me
         FROM company_policies p
         ORDER BY p.id DESC`
      )
      .all(req.user.id);

    const policies = rows.map((p) => {
      const acks = isPrivileged
        ? db
            .prepare(
              `SELECT pa.acknowledged_at, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
               FROM policy_acknowledgments pa
               JOIN employees e ON e.id = pa.employee_id
               WHERE pa.policy_id = ?
               ORDER BY pa.acknowledged_at DESC`
            )
            .all(p.id)
        : undefined;
      return {
        ...p,
        acknowledged_by_me: Boolean(p.acknowledged_by_me),
        total_active: totalActive,
        ...(acks ? { acknowledgments: acks } : {}),
      };
    });

    res.json({ policies });
  });

  router.post('/', requireRole('admin', 'hr'), (req, res) => {
    const { title, category = 'hr', version = '1.0', summary, content, requires_ack = true } = req.body || {};
    if (!title?.trim() || !summary?.trim() || !content?.trim()) {
      return res.status(400).json({ error: 'title, summary, and content are required' });
    }
    const safeCat = VALID_CATEGORIES.includes(category) ? category : 'hr';

    const ins = db
      .prepare(
        `INSERT INTO company_policies (title, category, version, summary, content, requires_ack, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(title).trim(),
        safeCat,
        String(version || '1.0').trim(),
        String(summary).trim(),
        String(content).trim(),
        requires_ack ? 1 : 0,
        req.user.id
      );

    const policy = db.prepare('SELECT * FROM company_policies WHERE id = ?').get(ins.lastInsertRowid);
    logAudit(db, req.user.id, 'CREATE_POLICY', 'company_policy', policy.id, { title: policy.title });
    res.status(201).json({ policy });
  });

  router.post('/:id/acknowledge', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, title FROM company_policies WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Policy not found' });
    }

    db.prepare(
      'INSERT OR IGNORE INTO policy_acknowledgments (policy_id, employee_id) VALUES (?, ?)'
    ).run(id, req.user.id);

    logAudit(db, req.user.id, 'ACKNOWLEDGE_POLICY', 'company_policy', id, { title: existing.title });
    res.json({ acknowledged: true, policy_id: id });
  });

  router.delete('/:id', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare('DELETE FROM company_policies WHERE id = ?').run(id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Policy not found' });
    }
    logAudit(db, req.user.id, 'DELETE_POLICY', 'company_policy', id);
    res.json({ deleted: true });
  });

  return router;
}
