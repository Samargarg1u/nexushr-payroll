import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthRouter } from './routes/auth.js';
import { createEmployeesRouter } from './routes/employees.js';
import { createLeaveRouter } from './routes/leave.js';
import { createAttendanceRouter } from './routes/attendance.js';
import { createPayrollRouter } from './routes/payroll.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createSettingsRouter } from './routes/settings.js';
import { createReimbursementsRouter } from './routes/reimbursements.js';
import { createSupportRouter } from './routes/support.js';
import { createAnnouncementsRouter } from './routes/announcements.js';
import { createAdvancesRouter } from './routes/advances.js';
import { createDocumentsRouter } from './routes/documents.js';
import { createAssetsRouter } from './routes/assets.js';
import { createChecklistsRouter } from './routes/checklists.js';
import { createFnfRouter } from './routes/fnf.js';
import { createReviewsRouter } from './routes/reviews.js';
import { createTaxDeclarationsRouter } from './routes/taxDeclarations.js';
import { createCompOffRouter } from './routes/compOff.js';
import { createShiftsRouter } from './routes/shifts.js';
import { createPoliciesRouter } from './routes/policies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

export function createApp(db) {
  const app = express();
  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : null;
  app.use(cors(allowedOrigins ? { origin: allowedOrigins } : undefined));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'nexushr-api' });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/employees', createEmployeesRouter(db));
  app.use('/api/leave', createLeaveRouter(db));
  app.use('/api/attendance', createAttendanceRouter(db));
  app.use('/api/payroll', createPayrollRouter(db));
  app.use('/api/dashboard', createDashboardRouter(db));
  app.use('/api/settings', createSettingsRouter(db));
  app.use('/api/reimbursements', createReimbursementsRouter(db));
  app.use('/api/support', createSupportRouter(db));
  app.use('/api/announcements', createAnnouncementsRouter(db));
  app.use('/api/advances', createAdvancesRouter(db));
  app.use('/api/documents', createDocumentsRouter(db));
  app.use('/api/assets', createAssetsRouter(db));
  app.use('/api/checklists', createChecklistsRouter(db));
  app.use('/api/fnf', createFnfRouter(db));
  app.use('/api/reviews', createReviewsRouter(db));
  app.use('/api/tax-declarations', createTaxDeclarationsRouter(db));
  app.use('/api/comp-off', createCompOffRouter(db));
  app.use('/api/shifts', createShiftsRouter(db));
  app.use('/api/policies', createPoliciesRouter(db));

  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) {
      console.error(err);
    }
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
