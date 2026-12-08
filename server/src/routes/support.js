import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit, withTransaction } from '../db/database.js';

const VALID_CATEGORIES = ['payroll', 'leave', 'attendance', 'account', 'technical', 'other'];
const VALID_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const VALID_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

function nextTicketCode(db) {
  const row = db.prepare('SELECT MAX(id) AS maxId FROM support_tickets').get();
  return `SUP-${String((row?.maxId || 0) + 1).padStart(3, '0')}`;
}

export function createSupportRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // Public contact support endpoint (accessible from login page before authentication)
  router.post('/public', (req, res) => {
    const { name, email, category = 'account', subject, message } = req.body || {};
    if (!name?.trim() || !email?.trim() || !subject?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Name, email, subject, and message are required' });
    }
    const safeCategory = VALID_CATEGORIES.includes(category) ? category : 'other';

    const created = withTransaction(db, () => {
      const code = nextTicketCode(db);
      const matchedEmp = db
        .prepare('SELECT id FROM employees WHERE LOWER(email) = LOWER(?)')
        .get(String(email).trim());

      const resInsert = db
        .prepare(
          `INSERT INTO support_tickets (
            ticket_code, employee_id, requester_name, requester_email,
            category, priority, subject, message, status
          ) VALUES (?, ?, ?, ?, ?, 'high', ?, ?, 'open')`
        )
        .run(
          code,
          matchedEmp?.id || null,
          String(name).trim(),
          String(email).trim().toLowerCase(),
          safeCategory,
          String(subject).trim(),
          String(message).trim()
        );

      const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(resInsert.lastInsertRowid);
      logAudit(db, matchedEmp?.id || null, 'PUBLIC_SUPPORT_TICKET', 'support_ticket', ticket.id, {
        ticket_code: code,
        requester_email: ticket.requester_email,
      });
      return ticket;
    });

    res.status(201).json({ ticket: created });
  });

  router.use(requireAuth);

  router.get('/tickets', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { status, category, priority } = req.query;

    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('st.employee_id = ?');
      params.push(req.user.id);
    }
    if (status) {
      clauses.push('st.status = ?');
      params.push(status);
    }
    if (category) {
      clauses.push('st.category = ?');
      params.push(category);
    }
    if (priority) {
      clauses.push('st.priority = ?');
      params.push(priority);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const tickets = db
      .prepare(
        `SELECT st.*,
                (a.first_name || ' ' || a.last_name) AS assigned_to_name,
                (SELECT COUNT(*) FROM support_replies sr WHERE sr.ticket_id = st.id) AS reply_count
         FROM support_tickets st
         LEFT JOIN employees a ON a.id = st.assigned_to
         ${where}
         ORDER BY CASE st.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END,
                  st.updated_at DESC, st.id DESC`
      )
      .all(...params);

    res.json({ tickets });
  });

  router.get('/tickets/:id', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const ticket = db
      .prepare(
        `SELECT st.*, (a.first_name || ' ' || a.last_name) AS assigned_to_name
         FROM support_tickets st
         LEFT JOIN employees a ON a.id = st.assigned_to
         WHERE st.id = ?`
      )
      .get(id);

    if (!ticket) {
      return res.status(404).json({ error: 'Support ticket not found' });
    }
    if (!isPrivileged && ticket.employee_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const replies = db
      .prepare('SELECT * FROM support_replies WHERE ticket_id = ? ORDER BY id ASC')
      .all(id);

    res.json({ ticket, replies });
  });

  router.post('/tickets', (req, res) => {
    const { category = 'other', priority = 'medium', subject, message } = req.body || {};
    if (!subject?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Subject and message are required' });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid ticket category' });
    }
    if (!VALID_PRIORITIES.includes(priority)) {
      return res.status(400).json({ error: 'Invalid ticket priority' });
    }

    const created = withTransaction(db, () => {
      const code = nextTicketCode(db);
      const resInsert = db
        .prepare(
          `INSERT INTO support_tickets (
            ticket_code, employee_id, requester_name, requester_email,
            category, priority, subject, message, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`
        )
        .run(
          code,
          req.user.id,
          `${req.user.first_name} ${req.user.last_name}`,
          req.user.email,
          category,
          priority,
          String(subject).trim(),
          String(message).trim()
        );

      const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(resInsert.lastInsertRowid);
      logAudit(db, req.user.id, 'CREATE_SUPPORT_TICKET', 'support_ticket', ticket.id, {
        ticket_code: code,
        category,
        priority,
      });
      return ticket;
    });

    res.status(201).json({ ticket: created });
  });

  router.post('/tickets/:id/replies', (req, res) => {
    const id = Number(req.params.id);
    const { message } = req.body || {};
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    if (!message?.trim()) {
      return res.status(400).json({ error: 'Reply message is required' });
    }

    const result = withTransaction(db, () => {
      const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
      if (!ticket) {
        const err = new Error('Support ticket not found');
        err.status = 404;
        throw err;
      }
      if (!isPrivileged && ticket.employee_id !== req.user.id) {
        const err = new Error('Forbidden');
        err.status = 403;
        throw err;
      }

      const replyRes = db
        .prepare(
          `INSERT INTO support_replies (ticket_id, author_id, author_name, author_role, message)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          id,
          req.user.id,
          `${req.user.first_name} ${req.user.last_name}`,
          req.user.role,
          String(message).trim()
        );

      const nextStatus = isPrivileged && ticket.status === 'open' ? 'in_progress' : ticket.status;
      const nextAssigned = isPrivileged && !ticket.assigned_to ? req.user.id : ticket.assigned_to;

      db.prepare(
        `UPDATE support_tickets
         SET status = ?, assigned_to = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, nextAssigned, id);

      logAudit(db, req.user.id, 'REPLY_SUPPORT_TICKET', 'support_ticket', id);

      return {
        reply: db.prepare('SELECT * FROM support_replies WHERE id = ?').get(replyRes.lastInsertRowid),
        ticket: db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id),
      };
    });

    res.status(201).json(result);
  });

  router.patch('/tickets/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Support ticket not found' });
    }
    if (!isPrivileged) {
      if (ticket.employee_id !== req.user.id || status !== 'closed') {
        return res.status(403).json({ error: 'Only HR/Admin can change ticket status' });
      }
    }

    db.prepare(
      `UPDATE support_tickets
       SET status = ?, assigned_to = COALESCE(assigned_to, ?), updated_at = datetime('now')
       WHERE id = ?`
    ).run(status, isPrivileged ? req.user.id : null, id);

    logAudit(db, req.user.id, 'UPDATE_SUPPORT_STATUS', 'support_ticket', id, { status });
    const updated = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
    res.json({ ticket: updated });
  });

  return router;
}
