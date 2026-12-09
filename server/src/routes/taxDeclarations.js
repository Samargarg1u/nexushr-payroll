import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';
import { round2 } from '../services/payrollCalculator.js';

export function createTaxDeclarationsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { tax_year, status } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('td.employee_id = ?');
      params.push(req.user.id);
    }
    if (tax_year) {
      clauses.push('td.tax_year = ?');
      params.push(Number(tax_year));
    }
    if (status) {
      clauses.push('td.status = ?');
      params.push(status);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const declarations = db
      .prepare(
        `SELECT td.*,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM tax_declarations td
         JOIN employees e ON e.id = td.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         LEFT JOIN employees rev ON rev.id = td.reviewed_by
         ${where}
         ORDER BY CASE td.status WHEN 'pending' THEN 0 ELSE 1 END, td.tax_year DESC, td.id DESC`
      )
      .all(...params);

    res.json({ declarations });
  });

  router.post('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const {
      employee_id,
      tax_year = new Date().getFullYear(),
      regime = 'new',
      sec_80c = 0,
      sec_80d = 0,
      hra_exemption = 0,
      other_exemptions = 0,
      notes = '',
    } = req.body || {};

    if (!['new', 'old'].includes(regime)) {
      return res.status(400).json({ error: 'Regime must be new or old' });
    }

    const targetEmpId = isPrivileged && employee_id ? Number(employee_id) : req.user.id;
    const yearNum = Number(tax_year);
    const s80c = round2(Math.max(0, Number(sec_80c || 0)));
    const s80d = round2(Math.max(0, Number(sec_80d || 0)));
    const hra = round2(Math.max(0, Number(hra_exemption || 0)));
    const other = round2(Math.max(0, Number(other_exemptions || 0)));

    db.prepare(
      `INSERT INTO tax_declarations (
        employee_id, tax_year, regime, sec_80c, sec_80d, hra_exemption, other_exemptions, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      ON CONFLICT(employee_id, tax_year) DO UPDATE SET
        regime = excluded.regime,
        sec_80c = excluded.sec_80c,
        sec_80d = excluded.sec_80d,
        hra_exemption = excluded.hra_exemption,
        other_exemptions = excluded.other_exemptions,
        notes = excluded.notes,
        status = 'pending',
        reviewed_by = NULL,
        reviewed_at = NULL,
        updated_at = datetime('now')`
    ).run(targetEmpId, yearNum, regime, s80c, s80d, hra, other, String(notes || '').trim() || null);

    const declaration = db
      .prepare(
        `SELECT td.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name
         FROM tax_declarations td JOIN employees e ON e.id = td.employee_id
         WHERE td.employee_id = ? AND td.tax_year = ?`
      )
      .get(targetEmpId, yearNum);

    logAudit(db, req.user.id, 'SUBMIT_TAX_DECLARATION', 'tax_declaration', declaration.id, {
      tax_year: yearNum,
      regime,
    });
    res.status(201).json({ declaration });
  });

  router.patch('/:id/review', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const { decision } = req.body || {};
    if (!['verified', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be verified or rejected' });
    }

    const existing = db.prepare('SELECT * FROM tax_declarations WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Tax declaration not found' });
    }

    db.prepare(
      `UPDATE tax_declarations
       SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(decision, req.user.id, id);

    const updated = db
      .prepare(
        `SELECT td.*, e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                (rev.first_name || ' ' || rev.last_name) AS reviewer_name
         FROM tax_declarations td
         JOIN employees e ON e.id = td.employee_id
         LEFT JOIN employees rev ON rev.id = td.reviewed_by
         WHERE td.id = ?`
      )
      .get(id);

    logAudit(db, req.user.id, 'REVIEW_TAX_DECLARATION', 'tax_declaration', id, { decision });
    res.json({ declaration: updated });
  });

  return router;
}
