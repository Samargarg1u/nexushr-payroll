import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';

const VALID_CATEGORIES = ['laptop', 'monitor', 'phone', 'badge', 'accessory'];
const VALID_STATUSES = ['available', 'assigned', 'maintenance', 'retired'];

export function createAssetsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const { status, category } = req.query;
    const clauses = [];
    const params = [];

    if (!isPrivileged) {
      clauses.push('ca.assigned_to = ?');
      params.push(req.user.id);
    }
    if (status) {
      clauses.push('ca.status = ?');
      params.push(status);
    }
    if (category) {
      clauses.push('ca.category = ?');
      params.push(category);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const assets = db
      .prepare(
        `SELECT ca.*,
                e.employee_code AS assignee_code,
                (e.first_name || ' ' || e.last_name) AS assignee_name,
                d.name AS assignee_department
         FROM company_assets ca
         LEFT JOIN employees e ON e.id = ca.assigned_to
         LEFT JOIN departments d ON d.id = e.department_id
         ${where}
         ORDER BY ca.id DESC`
      )
      .all(...params);

    res.json({ assets });
  });

  router.post('/', requireRole('admin', 'hr'), (req, res) => {
    const { name, category = 'laptop', serial_number = null, assigned_to = null, notes = null } = req.body || {};
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Asset name is required' });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid asset category' });
    }

    const maxRow = db.prepare('SELECT MAX(id) AS maxId FROM company_assets').get();
    const assetTag = req.body.asset_tag?.trim() || `AST-${String((maxRow?.maxId || 0) + 1).padStart(3, '0')}`;
    const assigneeId = assigned_to ? Number(assigned_to) : null;
    const status = assigneeId ? 'assigned' : 'available';
    const assignedDate = assigneeId ? new Date().toISOString().slice(0, 10) : null;

    try {
      const resInsert = db
        .prepare(
          `INSERT INTO company_assets (asset_tag, name, category, serial_number, assigned_to, assigned_date, status, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(assetTag, String(name).trim(), category, serial_number, assigneeId, assignedDate, status, notes);

      const asset = db
        .prepare(
          `SELECT ca.*, (e.first_name || ' ' || e.last_name) AS assignee_name
           FROM company_assets ca LEFT JOIN employees e ON e.id = ca.assigned_to WHERE ca.id = ?`
        )
        .get(resInsert.lastInsertRowid);

      logAudit(db, req.user.id, 'CREATE_ASSET', 'company_asset', asset.id, { assetTag, name: asset.name });
      res.status(201).json({ asset });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'Asset tag already exists' });
      }
      throw err;
    }
  });

  router.patch('/:id', requireRole('admin', 'hr'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM company_assets WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Asset not found' });
    }

    const body = req.body || {};
    const nextAssignee =
      body.assigned_to !== undefined ? (body.assigned_to ? Number(body.assigned_to) : null) : existing.assigned_to;
    let nextStatus = body.status || existing.status;
    if (body.assigned_to !== undefined) {
      nextStatus = nextAssignee ? 'assigned' : body.status || 'available';
    }
    if (!VALID_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid asset status' });
    }

    const nextAssignedDate =
      nextAssignee && nextAssignee !== existing.assigned_to
        ? new Date().toISOString().slice(0, 10)
        : nextAssignee
        ? existing.assigned_date
        : null;

    db.prepare(
      `UPDATE company_assets
       SET name = ?, category = ?, serial_number = ?, assigned_to = ?, assigned_date = ?, status = ?, notes = ?
       WHERE id = ?`
    ).run(
      body.name ? String(body.name).trim() : existing.name,
      body.category && VALID_CATEGORIES.includes(body.category) ? body.category : existing.category,
      body.serial_number !== undefined ? body.serial_number : existing.serial_number,
      nextAssignee,
      nextAssignedDate,
      nextStatus,
      body.notes !== undefined ? body.notes : existing.notes,
      id
    );

    const updated = db
      .prepare(
        `SELECT ca.*, e.employee_code AS assignee_code, (e.first_name || ' ' || e.last_name) AS assignee_name
         FROM company_assets ca LEFT JOIN employees e ON e.id = ca.assigned_to WHERE ca.id = ?`
      )
      .get(id);

    logAudit(db, req.user.id, 'UPDATE_ASSET', 'company_asset', id, { status: nextStatus, assigned_to: nextAssignee });
    res.json({ asset: updated });
  });

  return router;
}
