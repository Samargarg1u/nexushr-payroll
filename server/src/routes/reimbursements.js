import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

export function createReimbursementsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { status } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('r.employee_id = ?');
      params.push(req.user.id);
    }
    if (status) {
      clauses.push('r.status = ?');
      params.push(status);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const claims = db
      .prepare(
        `SELECT r.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM reimbursements r
         JOIN employees e ON e.id = r.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = r.reviewed_by
         ${where}
         ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC`
      )
      .all(...params);

    res.json({ claims });
  });

  router.post('/', (req, res) => {
    const { category = 'other', expense_date, amount, description } = req.body || {};
    if (!expense_date || !amount || Number(amount) <= 0 || !description?.trim()) {
      return res.status(400).json({ error: 'expense_date, positive amount, and description are required' });
    }
    if (!['travel', 'medical', 'equipment', 'meal', 'other'].includes(category)) {
      return res.status(400).json({ error: 'Invalid reimbursement category' });
    }

    const result = db
      .prepare(
        `INSERT INTO reimbursements (employee_id, category, expense_date, amount, description, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .run(req.user.id, category, expense_date, Number(amount), description.trim());

    const claim = db
      .prepare(
        `SELECT r.*, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM reimbursements r JOIN employees e ON e.id = r.employee_id
         WHERE r.id = ?`
      )
      .get(result.lastInsertRowid);

    logAudit(db, req.user.id, 'SUBMIT_REIMBURSEMENT', 'reimbursement', claim.id, {
      category,
      amount: Number(amount),
    });
    res.status(201).json({ claim });
  });

  router.patch('/:id/review', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision, review_notes = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approved or rejected' });
    }

    const existing = db.prepare('SELECT * FROM reimbursements WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Reimbursement claim not found' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ error: `Claim is already ${existing.status}` });
    }
    if (existing.employee_id === req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You cannot approve or reject your own reimbursement claim' });
    }

    db.prepare(
      `UPDATE reimbursements
       SET status = ?, reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now')
       WHERE id = ?`
    ).run(decision, req.user.id, review_notes.trim() || null, id);

    logAudit(db, req.user.id, `REIMBURSEMENT_${decision.toUpperCase()}`, 'reimbursement', id, {
      employee_id: existing.employee_id,
      amount: existing.amount,
    });

    const updated = db
      .prepare(
        `SELECT r.*, (e.first_name || ' ' || e.last_name) AS employee_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM reimbursements r
         JOIN employees e ON e.id = r.employee_id
         LEFT JOIN employees rev ON rev.id = r.reviewed_by
         WHERE r.id = ?`
      )
      .get(id);
    res.json({ claim: updated });
  });

  return router;
}
