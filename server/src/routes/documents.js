import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

const VALID_DOC_TYPES = ['id_proof', 'pan_tax', 'offer_letter', 'bank_proof', 'other'];

export function createDocumentsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { employee_id, status } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('ed.employee_id = ?');
      params.push(req.user.id);
    } else if (employee_id) {
      clauses.push('ed.employee_id = ?');
      params.push(Number(employee_id));
    }
    if (status) {
      clauses.push('ed.status = ?');
      params.push(status);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const documents = db
      .prepare(
        `SELECT ed.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (v.first_name || ' ' || v.last_name) AS verified_by_name
         FROM employee_documents ed
         JOIN employees e ON e.id = ed.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees v ON v.id = ed.verified_by
         ${where}
         ORDER BY CASE ed.status WHEN 'pending' THEN 0 ELSE 1 END, ed.id DESC`
      )
      .all(...params);

    res.json({ documents });
  });

  router.post('/', (req, res) => {
    const { doc_type = 'other', title, file_name, file_data_url, employee_id } = req.body || {};
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const targetEmpId = isPrivileged && employee_id ? Number(employee_id) : req.user.id;

    if (!title?.trim() || !file_name?.trim() || !file_data_url) {
      return res.status(400).json({ error: 'title, file_name, and file_data_url are required' });
    }
    if (!VALID_DOC_TYPES.includes(doc_type)) {
      return res.status(400).json({ error: 'Invalid document type' });
    }
    if (!String(file_data_url).startsWith('data:') || String(file_data_url).length > 1_800_000) {
      return res.status(400).json({ error: 'File must be a valid data URL under 1.2 MB' });
    }

    const result = db
      .prepare(
        `INSERT INTO employee_documents (employee_id, doc_type, title, file_name, file_data_url, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .run(targetEmpId, doc_type, String(title).trim(), String(file_name).trim(), String(file_data_url));

    const doc = db
      .prepare(
        `SELECT ed.*, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM employee_documents ed JOIN employees e ON e.id = ed.employee_id
         WHERE ed.id = ?`
      )
      .get(result.lastInsertRowid);

    logAudit(db, req.user.id, 'UPLOAD_DOCUMENT', 'employee_document', doc.id, {
      doc_type,
      title: doc.title,
    });
    res.status(201).json({ document: doc });
  });

  router.patch('/:id/verify', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision } = req.body || {};
    if (!['verified', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be verified or rejected' });
    }
    const existing = db.prepare('SELECT * FROM employee_documents WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Document not found' });
    }

    db.prepare(
      `UPDATE employee_documents SET status = ?, verified_by = ?, verified_at = datetime('now') WHERE id = ?`
    ).run(decision, req.user.id, id);

    logAudit(db, req.user.id, `DOCUMENT_${decision.toUpperCase()}`, 'employee_document', id);
    const updated = db
      .prepare(
        `SELECT ed.*, (e.first_name || ' ' || e.last_name) AS employee_name,
                (v.first_name || ' ' || v.last_name) AS verified_by_name
         FROM employee_documents ed
         JOIN employees e ON e.id = ed.employee_id
         LEFT JOIN employees v ON v.id = ed.verified_by
         WHERE ed.id = ?`
      )
      .get(id);
    res.json({ document: updated });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const existing = db.prepare('SELECT * FROM employee_documents WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Document not found' });
    }
    if (!isPrivileged && existing.employee_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    db.prepare('DELETE FROM employee_documents WHERE id = ?').run(id);
    logAudit(db, req.user.id, 'DELETE_DOCUMENT', 'employee_document', id);
    res.json({ deleted: id });
  });

  return router;
}
