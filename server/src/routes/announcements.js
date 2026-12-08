import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

export function createAnnouncementsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (_req, res) => {
    const announcements = db
      .prepare(
        `SELECT a.*, (e.first_name || ' ' || e.last_name) AS author_name, e.designation AS author_designation
         FROM announcements a
         LEFT JOIN employees e ON e.id = a.created_by
         ORDER BY a.pinned DESC, a.id DESC
         LIMIT 25`
      )
      .all();
    res.json({ announcements });
  });

  router.post('/', requireRole('admin', 'hr'), (req, res) => {
    const { title, message, priority = 'normal', pinned = true } = req.body || {};
    if (!title?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Title and message are required' });
    }
    if (!['normal', 'important', 'urgent'].includes(priority)) {
      return res.status(400).json({ error: 'Invalid priority' });
    }

    const resInsert = db
      .prepare(
        `INSERT INTO announcements (title, message, priority, pinned, created_by)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(String(title).trim(), String(message).trim(), priority, pinned ? 1 : 0, req.user.id);

    const announcement = db
      .prepare(
        `SELECT a.*, (e.first_name || ' ' || e.last_name) AS author_name, e.designation AS author_designation
         FROM announcements a
         LEFT JOIN employees e ON e.id = a.created_by
         WHERE a.id = ?`
      )
      .get(resInsert.lastInsertRowid);

    logAudit(db, req.user.id, 'CREATE_ANNOUNCEMENT', 'announcement', announcement.id, {
      title: announcement.title,
      priority,
    });
    res.status(201).json({ announcement });
  });

  router.delete('/:id', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }
    logAudit(db, req.user.id, 'DELETE_ANNOUNCEMENT', 'announcement', id);
    res.json({ deleted: id });
  });

  return router;
}
