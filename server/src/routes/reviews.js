import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

export function createReviewsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { employee_id, review_period } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('pr.employee_id = ?');
      params.push(req.user.id);
    } else if (employee_id) {
      clauses.push('pr.employee_id = ?');
      params.push(Number(employee_id));
    }
    if (review_period) {
      clauses.push('pr.review_period = ?');
      params.push(review_period);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const reviews = db
      .prepare(
        `SELECT pr.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                e.designation, d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM performance_reviews pr
         JOIN employees e ON e.id = pr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = pr.reviewer_id
         ${where}
         ORDER BY pr.id DESC`
      )
      .all(...params);

    res.json({ reviews });
  });

  router.post('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { employee_id, review_period = '2026-Q4', goal_title, goal_description = '' } = req.body || {};
    const targetEmpId = isPrivileged && employee_id ? Number(employee_id) : req.user.id;

    if (!goal_title?.trim() || !review_period?.trim()) {
      return res.status(400).json({ error: 'review_period and goal_title are required' });
    }

    const resIns = db
      .prepare(
        `INSERT INTO performance_reviews (employee_id, review_period, goal_title, goal_description, status)
         VALUES (?, ?, ?, ?, 'active')`
      )
      .run(targetEmpId, String(review_period).trim(), String(goal_title).trim(), String(goal_description).trim());

    const review = db
      .prepare(
        `SELECT pr.*, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM performance_reviews pr JOIN employees e ON e.id = pr.employee_id WHERE pr.id = ?`
      )
      .get(resIns.lastInsertRowid);

    logAudit(db, req.user.id, 'CREATE_GOAL', 'performance_review', review.id, { goal_title: review.goal_title });
    res.status(201).json({ review });
  });

  router.patch('/:id/self', (req, res) => {
    const id = Number(req.params.id);
    const { self_rating, self_comments = '' } = req.body || {};
    const rating = Number(self_rating);
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'self_rating must be between 1 and 5' });
    }

    const existing = db.prepare('SELECT * FROM performance_reviews WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Performance goal not found' });
    }
    if (existing.employee_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You can only submit self-reviews for your own goals' });
    }

    const nextStatus = existing.status === 'completed' ? 'completed' : 'self_submitted';
    db.prepare(
      `UPDATE performance_reviews
       SET self_rating = ?, self_comments = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(rating, String(self_comments).trim(), nextStatus, id);

    const updated = db.prepare('SELECT * FROM performance_reviews WHERE id = ?').get(id);
    res.json({ review: updated });
  });

  router.patch('/:id/evaluate', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { manager_rating, manager_comments = '' } = req.body || {};
    const rating = Number(manager_rating);
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'manager_rating must be between 1 and 5' });
    }

    const existing = db.prepare('SELECT * FROM performance_reviews WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Performance goal not found' });
    }

    db.prepare(
      `UPDATE performance_reviews
       SET manager_rating = ?, manager_comments = ?, status = 'completed',
           reviewer_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(rating, String(manager_comments).trim(), req.user.id, id);

    logAudit(db, req.user.id, 'EVALUATE_REVIEW', 'performance_review', id, { manager_rating: rating });
    const updated = db
      .prepare(
        `SELECT pr.*, (e.first_name || ' ' || e.last_name) AS employee_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM performance_reviews pr
         JOIN employees e ON e.id = pr.employee_id
         LEFT JOIN employees rev ON rev.id = pr.reviewer_id
         WHERE pr.id = ?`
      )
      .get(id);
    res.json({ review: updated });
  });

  return router;
}
