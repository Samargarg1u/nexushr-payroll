import { Router } from 'express';
import { createAuthMiddleware, requireRole } from '../middleware/auth.js';
import { logAudit } from '../db/database.js';
import { ensureCoreDefaults } from '../db/seed.js';

const ALLOWED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'];

export function createSettingsRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/branding', (_req, res) => {
    ensureCoreDefaults(db);
    const branding = db
      .prepare(
        `SELECT app_name, company_legal_name, tagline, logo_data_url,
                currency_code, standard_shift_hours, overtime_multiplier,
                support_email, support_phone, workweek_type,
                tax_slabs_json, pt_threshold, pt_amount, updated_at
         FROM company_settings WHERE id = 1`
      )
      .get();
    res.json({ branding });
  });

  router.put('/branding', requireAuth, requireRole('admin'), (req, res) => {
    ensureCoreDefaults(db);
    const {
      app_name,
      company_legal_name,
      tagline,
      logo_data_url,
      currency_code,
      standard_shift_hours,
      overtime_multiplier,
      support_email,
      support_phone,
      workweek_type,
      tax_slabs_json,
      pt_threshold,
      pt_amount,
    } = req.body || {};

    if (!app_name?.trim() || !company_legal_name?.trim()) {
      return res.status(400).json({ error: 'App name and legal company name are required' });
    }

    if (logo_data_url) {
      const str = String(logo_data_url);
      if (!str.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Logo must be a valid image data URL (PNG, JPG, SVG, or WebP)' });
      }
      if (str.length > 1_500_000) {
        return res.status(400).json({ error: 'Logo image is too large (max ~1 MB)' });
      }
    }

    const existing = db.prepare('SELECT * FROM company_settings WHERE id = 1').get();
    const nextCurrency = currency_code ? String(currency_code).toUpperCase() : existing.currency_code;
    if (!ALLOWED_CURRENCIES.includes(nextCurrency)) {
      return res.status(400).json({ error: `currency_code must be one of: ${ALLOWED_CURRENCIES.join(', ')}` });
    }

    const nextShiftHours =
      standard_shift_hours !== undefined ? Number(standard_shift_hours) : existing.standard_shift_hours;
    if (Number.isNaN(nextShiftHours) || nextShiftHours < 4 || nextShiftHours > 14) {
      return res.status(400).json({ error: 'standard_shift_hours must be between 4 and 14' });
    }

    const nextOtMult =
      overtime_multiplier !== undefined ? Number(overtime_multiplier) : existing.overtime_multiplier;
    if (Number.isNaN(nextOtMult) || nextOtMult < 1 || nextOtMult > 3) {
      return res.status(400).json({ error: 'overtime_multiplier must be between 1.0 and 3.0' });
    }

    const nextWorkweek = workweek_type ? String(workweek_type) : existing.workweek_type || 'mon_fri';
    if (!['mon_fri', 'mon_sat'].includes(nextWorkweek)) {
      return res.status(400).json({ error: 'workweek_type must be mon_fri or mon_sat' });
    }

    let nextTaxSlabsJson = existing.tax_slabs_json;
    if (tax_slabs_json !== undefined) {
      try {
        const parsed = typeof tax_slabs_json === 'string' ? JSON.parse(tax_slabs_json) : tax_slabs_json;
        if (!Array.isArray(parsed) || parsed.length === 0) {
          return res.status(400).json({ error: 'tax_slabs_json must be a non-empty array of slabs' });
        }
        for (const s of parsed) {
          if (typeof s.rate !== 'number' || s.rate < 0 || s.rate > 0.6) {
            return res.status(400).json({ error: 'Each tax slab rate must be between 0 and 0.6' });
          }
        }
        nextTaxSlabsJson = JSON.stringify(parsed);
      } catch {
        return res.status(400).json({ error: 'Invalid tax_slabs_json format' });
      }
    }

    const nextPtThreshold = pt_threshold !== undefined ? Number(pt_threshold) : existing.pt_threshold;
    const nextPtAmount = pt_amount !== undefined ? Number(pt_amount) : existing.pt_amount;

    db.prepare(
      `UPDATE company_settings
       SET app_name = ?,
           company_legal_name = ?,
           tagline = ?,
           logo_data_url = ?,
           currency_code = ?,
           standard_shift_hours = ?,
           overtime_multiplier = ?,
           support_email = ?,
           support_phone = ?,
           workweek_type = ?,
           tax_slabs_json = ?,
           pt_threshold = ?,
           pt_amount = ?,
           updated_at = datetime('now')
       WHERE id = 1`
    ).run(
      String(app_name).trim(),
      String(company_legal_name).trim(),
      tagline !== undefined ? String(tagline).trim() : existing.tagline,
      logo_data_url === undefined ? existing.logo_data_url : logo_data_url || null,
      nextCurrency,
      nextShiftHours,
      nextOtMult,
      support_email !== undefined ? (String(support_email).trim() || existing.support_email) : existing.support_email,
      support_phone !== undefined ? (String(support_phone).trim() || existing.support_phone) : existing.support_phone,
      nextWorkweek,
      nextTaxSlabsJson,
      Number.isNaN(nextPtThreshold) ? existing.pt_threshold : nextPtThreshold,
      Number.isNaN(nextPtAmount) ? existing.pt_amount : nextPtAmount
    );

    const branding = db
      .prepare(
        `SELECT app_name, company_legal_name, tagline, logo_data_url,
                currency_code, standard_shift_hours, overtime_multiplier,
                support_email, support_phone, workweek_type,
                tax_slabs_json, pt_threshold, pt_amount, updated_at
         FROM company_settings WHERE id = 1`
      )
      .get();

    logAudit(db, req.user.id, 'UPDATE_BRANDING', 'company_settings', 1, {
      app_name: branding.app_name,
      currency_code: branding.currency_code,
      standard_shift_hours: branding.standard_shift_hours,
      overtime_multiplier: branding.overtime_multiplier,
    });

    res.json({ branding });
  });

  router.get('/audit-logs', requireAuth, requireRole('admin'), (req, res) => {
    const { action, entity_type, search = '' } = req.query;
    const limit = Math.min(250, Math.max(10, Number(req.query.limit) || 100));
    const clauses = [];
    const params = [];

    if (action) {
      clauses.push('al.action = ?');
      params.push(action);
    }
    if (entity_type) {
      clauses.push('al.entity_type = ?');
      params.push(entity_type);
    }
    if (search) {
      clauses.push(
        `(LOWER(al.action) LIKE ? OR LOWER(COALESCE(al.details, '')) LIKE ? OR LOWER(COALESCE(e.first_name || ' ' || e.last_name, '')) LIKE ?)`
      );
      const q = `%${String(search).toLowerCase()}%`;
      params.push(q, q, q);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const logs = db
      .prepare(
        `SELECT al.*,
                e.employee_code AS actor_code,
                (e.first_name || ' ' || e.last_name) AS actor_name,
                e.role AS actor_role
         FROM audit_logs al
         LEFT JOIN employees e ON e.id = al.actor_id
         ${where}
         ORDER BY al.id DESC
         LIMIT ?`
      )
      .all(...params, limit);

    res.json({ logs });
  });

  return router;
}
