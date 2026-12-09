import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/db/database.js';
import { ensureSeeded } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

let db;
let server;
let baseUrl;

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  db = createDatabase(':memory:');
  ensureSeeded(db);
  const app = createApp(db);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

test('Authentication and RBAC enforcement', async () => {
  const unauth = await api('/employees');
  assert.equal(unauth.status, 401);

  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'priya.eng@payflow.io', password: 'password123' },
  });
  assert.equal(empLogin.status, 200);
  const empToken = empLogin.data.token;

  // Employee cannot preview payroll
  const forbiddenPreview = await api('/payroll/runs/preview', {
    method: 'POST',
    token: empToken,
    body: { year: 2026, month: 12 },
  });
  assert.equal(forbiddenPreview.status, 403);

  // Employee directory hides other employees' compensation
  const dir = await api('/employees', { token: empToken });
  assert.equal(dir.status, 200);
  const adminRow = dir.data.employees.find((e) => e.email === 'elena.admin@payflow.io');
  const selfRow = dir.data.employees.find((e) => e.email === 'priya.eng@payflow.io');
  assert.equal(adminRow.base_salary, undefined);
  assert.equal(typeof selfRow.base_salary, 'number');
});

test('Employee onboarding creates leave balances and supports updates', async () => {
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const created = await api('/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      first_name: 'Jordan',
      last_name: 'Lee',
      email: 'jordan.lee@payflow.io',
      password: 'securePassword1!',
      designation: 'Product Analyst',
      department_id: 4,
      join_date: '2026-12-01',
      base_salary: 4500,
      hra: 1200,
      transport_allowance: 300,
      special_allowance: 500,
    },
  });
  assert.equal(created.status, 201);
  const newId = created.data.employee.id;

  const balances = await api(`/leave/balances?employee_id=${newId}&year=2026`, { token: hrToken });
  assert.equal(balances.status, 200);
  assert.equal(balances.data.balances.length, 4);
  const annual = balances.data.balances.find((b) => b.code === 'ANNUAL');
  assert.equal(annual.allocated, 18);
});

test('Leave submission, overlap check, approval & cancellation flow', async () => {
  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'david.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;

  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const typesRes = await api('/leave/types', { token: empToken });
  const annualType = typesRes.data.leaveTypes.find((t) => t.code === 'ANNUAL');

  // Apply for Dec 14-15, 2026 (2 working days)
  const apply1 = await api('/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      leave_type_id: annualType.id,
      start_date: '2026-12-14',
      end_date: '2026-12-15',
      reason: 'Personal winter break',
    },
  });
  assert.equal(apply1.status, 201);
  assert.equal(apply1.data.request.days_count, 2);

  // Overlapping request must be rejected with 409
  const overlap = await api('/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      leave_type_id: annualType.id,
      start_date: '2026-12-15',
      end_date: '2026-12-16',
      reason: 'Overlap test',
    },
  });
  assert.equal(overlap.status, 409);

  // HR approves request
  const approve = await api(`/leave/requests/${apply1.data.request.id}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'approved', review_notes: 'Enjoy!' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.request.status, 'approved');

  // Submit another and cancel it
  const apply2 = await api('/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      leave_type_id: annualType.id,
      start_date: '2026-12-28',
      end_date: '2026-12-28',
      reason: 'Errand',
    },
  });
  assert.equal(apply2.status, 201);

  const cancel = await api(`/leave/requests/${apply2.data.request.id}/cancel`, {
    method: 'PATCH',
    token: empToken,
  });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.request.status, 'cancelled');
});

test('Attendance clock-in and clock-out computes hours and overtime', async () => {
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const ci = await api('/attendance/clock-in', {
    method: 'POST',
    token: hrToken,
    body: { date: '2026-12-09', clock_in: '09:00' },
  });
  assert.equal(ci.status, 201);
  assert.equal(ci.data.record.status, 'present');

  const co = await api('/attendance/clock-out', {
    method: 'POST',
    token: hrToken,
    body: { date: '2026-12-09', clock_out: '19:30' },
  });
  assert.equal(co.status, 200);
  assert.equal(co.data.record.hours_worked, 10.5);
  assert.equal(co.data.record.overtime_hours, 2);
});

test('Payroll lifecycle: generate draft -> adjust item -> finalize -> mark paid -> employee payslip', async () => {
  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminToken = adminLogin.data.token;

  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'priya.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;

  // Generate Dec 2026 draft
  const draftRes = await api('/payroll/runs', {
    method: 'POST',
    token: adminToken,
    body: { year: 2026, month: 12, cutoff_date: '2026-12-03', notes: 'Dec 2026 draft' },
  });
  assert.equal(draftRes.status, 201);
  assert.equal(draftRes.data.run.status, 'draft');
  const runId = draftRes.data.run.id;

  const priyaItem = draftRes.data.items.find((i) => i.employee_code === 'EMP-003');
  assert.ok(priyaItem);

  // Employee cannot view draft payslip yet
  const draftSlip = await api(`/payroll/items/${priyaItem.id}/payslip`, { token: empToken });
  assert.equal(draftSlip.status, 403);

  // Admin adds $500 bonus to Priya
  const adjRes = await api(`/payroll/items/${priyaItem.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { bonus: 500, other_deductions: 0, adjustment_notes: 'Year-end bonus' },
  });
  assert.equal(adjRes.status, 200);
  assert.equal(adjRes.data.item.bonus, 500);
  assert.ok(adjRes.data.item.net_pay > priyaItem.net_pay);

  // Finalize & Mark Paid
  const finRes = await api(`/payroll/runs/${runId}/finalize`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(finRes.status, 200);
  assert.equal(finRes.data.run.status, 'finalized');

  const paidRes = await api(`/payroll/runs/${runId}/mark-paid`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(paidRes.status, 200);
  assert.equal(paidRes.data.run.status, 'paid');

  // Now Priya can view her Dec 2026 payslip
  const releasedSlip = await api(`/payroll/items/${priyaItem.id}/payslip`, { token: empToken });
  assert.equal(releasedSlip.status, 200);
  assert.equal(releasedSlip.data.payslip.bonus, 500);
  assert.equal(releasedSlip.data.payslip.run_status, 'paid');
});

test('Fresh database initial admin setup flow works once and locks afterward', async () => {
  const freshDb = createDatabase(':memory:');
  const freshApp = createApp(freshDb);
  let freshServer;
  let freshUrl;
  await new Promise((resolve) => {
    freshServer = freshApp.listen(0, '127.0.0.1', () => {
      freshUrl = `http://127.0.0.1:${freshServer.address().port}/api`;
      resolve();
    });
  });

  try {
    const statusRes = await fetch(`${freshUrl}/auth/setup-status`).then((r) => r.json());
    assert.equal(statusRes.needsSetup, true);
    assert.equal(statusRes.fixedAdminEmail, 'admin@payflow.io');
    assert.ok(statusRes.departments.length > 0);

    const setupRes = await fetch(`${freshUrl}/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Alex',
        last_name: 'Morgan',
        email: 'anything-ignored@acme.com',
        password: 'StrongPassword123',
        designation: 'Founder & CEO',
      }),
    });
    assert.equal(setupRes.status, 201);
    const setupData = await setupRes.json();
    assert.equal(setupData.user.role, 'admin');
    assert.equal(setupData.user.email, 'admin@payflow.io');
    assert.ok(setupData.token);

    // Primary Admin email cannot be changed via PUT /api/employees/:id
    const changeAdminEmail = await fetch(`${freshUrl}/employees/${setupData.user.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupData.token}`,
      },
      body: JSON.stringify({ email: 'changed@acme.com' }),
    });
    assert.equal(changeAdminEmail.status, 403);

    const afterStatus = await fetch(`${freshUrl}/auth/setup-status`).then((r) => r.json());
    assert.equal(afterStatus.needsSetup, false);

    // Second setup attempt must be blocked
    const secondSetup = await fetch(`${freshUrl}/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Other',
        last_name: 'User',
        email: 'other@acme.com',
        password: 'StrongPassword123',
      }),
    });
    assert.equal(secondSetup.status, 409);

    // Public self-registration creates an employee (never admin) and rejects duplicate email
    const regRes = await fetch(`${freshUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Sam',
        last_name: 'Taylor',
        email: 'sam@acme.com',
        password: 'userPass123',
        role: 'admin',
        designation: 'Engineer',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.user.role, 'employee');
    assert.equal(regData.user.employee_code, 'EMP-002');
    assert.ok(regData.token);

    const dupReg = await fetch(`${freshUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: 'Sam',
        last_name: 'Taylor',
        email: 'sam@acme.com',
        password: 'userPass123',
      }),
    });
    assert.equal(dupReg.status, 409);
  } finally {
    await new Promise((resolve) => freshServer.close(resolve));
    freshDb.close();
  }
});

test('HR governance: Maker-Checker payroll, Admin account protection, password reset & bulk attendance', async () => {
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  // HR cannot modify, deactivate, or reset password of an Admin (id=1)
  const editAdmin = await api('/employees/1', {
    method: 'PUT',
    token: hrToken,
    body: { base_salary: 1000 },
  });
  assert.equal(editAdmin.status, 403);

  const statusAdmin = await api('/employees/1/status', {
    method: 'PATCH',
    token: hrToken,
    body: { status: 'terminated' },
  });
  assert.equal(statusAdmin.status, 403);

  const resetAdminPw = await api('/employees/1/reset-password', {
    method: 'POST',
    token: hrToken,
    body: { newPassword: 'hacked123' },
  });
  assert.equal(resetAdminPw.status, 403);

  // HR CAN reset a regular employee's password (id=8 Noah)
  const resetEmpPw = await api('/employees/8/reset-password', {
    method: 'POST',
    token: hrToken,
    body: { newPassword: 'newTempPass1!' },
  });
  assert.equal(resetEmpPw.status, 200);

  const empNewLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'noah.eng@payflow.io', password: 'newTempPass1!' },
  });
  assert.equal(empNewLogin.status, 200);

  // HR CAN bulk-mark attendance for Engineering (dept 1)
  const bulkRes = await api('/attendance/bulk', {
    method: 'POST',
    token: hrToken,
    body: { work_date: '2026-12-16', department_id: 1, status: 'remote' },
  });
  assert.equal(bulkRes.status, 200);
  assert.ok(bulkRes.data.updatedCount >= 3);

  // Maker-Checker: HR can generate a draft payroll for Jan 2026, but CANNOT finalize or mark paid
  const hrDraft = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 1, cutoff_date: '2026-01-31' },
  });
  assert.equal(hrDraft.status, 201);
  const janRunId = hrDraft.data.run.id;

  const hrFinalize = await api(`/payroll/runs/${janRunId}/finalize`, {
    method: 'POST',
    token: hrToken,
  });
  assert.equal(hrFinalize.status, 403);

  // Admin CAN finalize and mark paid
  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminToken = adminLogin.data.token;

  const adminFin = await api(`/payroll/runs/${janRunId}/finalize`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(adminFin.status, 200);

  const hrPaid = await api(`/payroll/runs/${janRunId}/mark-paid`, {
    method: 'POST',
    token: hrToken,
  });
  assert.equal(hrPaid.status, 403);

  const adminPaid = await api(`/payroll/runs/${janRunId}/mark-paid`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(adminPaid.status, 200);
});

test('Company branding settings: public read and Admin-only update', async () => {
  const pubRes = await api('/settings/branding');
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.data.branding.app_name, 'NexusHR');

  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrPut = await api('/settings/branding', {
    method: 'PUT',
    token: hrLogin.data.token,
    body: { app_name: 'Hacked', company_legal_name: 'Hacked Inc.' },
  });
  assert.equal(hrPut.status, 403);

  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminPut = await api('/settings/branding', {
    method: 'PUT',
    token: adminLogin.data.token,
    body: {
      app_name: 'ApexPeople',
      company_legal_name: 'Apex Technologies Pvt. Ltd.',
      tagline: 'Enterprise Payroll & Leave',
      logo_data_url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    },
  });
  assert.equal(adminPut.status, 200);
  assert.equal(adminPut.data.branding.app_name, 'ApexPeople');
  assert.equal(adminPut.data.branding.company_legal_name, 'Apex Technologies Pvt. Ltd.');
});

test('Reimbursements flow integrates into payroll, plus audit logs, profile & notifications', async () => {
  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'david.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;

  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminToken = adminLogin.data.token;

  // Employee updates own profile contact info
  const profRes = await api('/auth/profile', {
    method: 'PUT',
    token: empToken,
    body: { phone: '+1-555-9999', bank_account_last4: '7777', role: 'admin' },
  });
  assert.equal(profRes.status, 200);
  assert.equal(profRes.data.user.phone, '+1-555-9999');
  assert.equal(profRes.data.user.bank_account_last4, '7777');
  assert.equal(profRes.data.user.role, 'employee');

  // Employee submits reimbursement claim for Feb 2026
  const claimRes = await api('/reimbursements', {
    method: 'POST',
    token: empToken,
    body: {
      category: 'travel',
      expense_date: '2026-02-10',
      amount: 250,
      description: 'Client site train ticket',
    },
  });
  assert.equal(claimRes.status, 201);
  const claimId = claimRes.data.claim.id;

  // HR approves the claim
  const revRes = await api(`/reimbursements/${claimId}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'approved', review_notes: 'Receipt verified' },
  });
  assert.equal(revRes.status, 200);
  assert.equal(revRes.data.claim.status, 'approved');

  // Generate Feb 2026 payroll and confirm $250 reimbursement is included
  const febDraft = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 2, cutoff_date: '2026-02-28' },
  });
  assert.equal(febDraft.status, 201);
  const davidItem = febDraft.data.items.find((i) => i.employee_code === 'EMP-004');
  assert.equal(davidItem.reimbursement_pay, 250);

  // Admin finalizes & marks paid -> reimbursement becomes 'paid'
  await api(`/payroll/runs/${febDraft.data.run.id}/finalize`, { method: 'POST', token: adminToken });
  await api(`/payroll/runs/${febDraft.data.run.id}/mark-paid`, { method: 'POST', token: adminToken });

  const claimsAfter = await api('/reimbursements', { token: empToken });
  const paidClaim = claimsAfter.data.claims.find((c) => c.id === claimId);
  assert.equal(paidClaim.status, 'paid');

  // Audit logs restricted to Admin
  const hrAudit = await api('/settings/audit-logs', { token: hrToken });
  assert.equal(hrAudit.status, 403);

  const adminAudit = await api('/settings/audit-logs?limit=20', { token: adminToken });
  assert.equal(adminAudit.status, 200);
  assert.ok(adminAudit.data.logs.length > 0);

  // Notifications endpoint works
  const notifRes = await api('/dashboard/notifications', { token: adminToken });
  assert.equal(notifRes.status, 200);
  assert.ok(Array.isArray(notifRes.data.items));
});

test('Contact & Support system: public inquiry, employee ticket, HR reply & status resolution', async () => {
  // Public inquiry from login screen
  const pubRes = await api('/support/public', {
    method: 'POST',
    body: {
      name: 'David Kim',
      email: 'david.eng@payflow.io',
      category: 'account',
      subject: 'Cannot sign in on new laptop',
      message: 'Please help verify my login email.',
    },
  });
  assert.equal(pubRes.status, 201);
  assert.ok(pubRes.data.ticket.ticket_code.startsWith('SUP-'));
  assert.equal(pubRes.data.ticket.status, 'open');

  // Employee creates a payroll ticket
  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'priya.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;

  const createTicket = await api('/support/tickets', {
    method: 'POST',
    token: empToken,
    body: {
      category: 'payroll',
      priority: 'high',
      subject: 'Overtime hours question',
      message: 'Please check Dec 1 overtime hours.',
    },
  });
  assert.equal(createTicket.status, 201);
  const priyaTicketId = createTicket.data.ticket.id;

  // Priya cannot view David's public ticket
  const forbiddenThread = await api(`/support/tickets/${pubRes.data.ticket.id}`, { token: empToken });
  assert.equal(forbiddenThread.status, 403);

  // HR sees all tickets, replies -> auto transitions 'open' to 'in_progress', then resolves
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const allTickets = await api('/support/tickets', { token: hrToken });
  assert.equal(allTickets.status, 200);
  assert.ok(allTickets.data.tickets.length >= 2);

  const replyRes = await api(`/support/tickets/${priyaTicketId}/replies`, {
    method: 'POST',
    token: hrToken,
    body: { message: 'Verified — 3 overtime hours are logged and included.' },
  });
  assert.equal(replyRes.status, 201);
  assert.equal(replyRes.data.ticket.status, 'in_progress');

  const resolveRes = await api(`/support/tickets/${priyaTicketId}/status`, {
    method: 'PATCH',
    token: hrToken,
    body: { status: 'resolved' },
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.data.ticket.status, 'resolved');
});

test('Multi-day holiday creation skips weekends and registers all selected days', async () => {
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  // Fri 2026-10-30 through Tue 2026-11-03 (includes Sat Oct 31 and Sun Nov 1) -> 3 weekdays
  const holRes = await api('/leave/holidays', {
    method: 'POST',
    token: hrToken,
    body: {
      start_date: '2026-10-30',
      end_date: '2026-11-03',
      name: 'Autumn Break',
      skip_weekends: true,
    },
  });
  assert.equal(holRes.status, 201);
  assert.equal(holRes.data.addedCount, 3);
  assert.deepEqual(
    holRes.data.holidays.map((h) => h.holiday_date),
    ['2026-10-30', '2026-11-02', '2026-11-03']
  );
});

test('Announcements, workweek schedule, salary revisions, document vault, advances EMI & annual reports', async () => {
  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminToken = adminLogin.data.token;

  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'david.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;

  // 1. Announcements
  const empPostNotice = await api('/announcements', {
    method: 'POST',
    token: empToken,
    body: { title: 'Unauthorized', message: 'Test' },
  });
  assert.equal(empPostNotice.status, 403);

  const postNotice = await api('/announcements', {
    method: 'POST',
    token: adminToken,
    body: { title: 'Annual Town Hall', message: 'Friday at 4 PM', priority: 'important' },
  });
  assert.equal(postNotice.status, 201);

  const dashEmp = await api('/dashboard', { token: empToken });
  assert.ok(dashEmp.data.announcements.some((a) => a.title === 'Annual Town Hall'));

  // 2. Custom workweek (mon_sat)
  const updateWw = await api('/settings/branding', {
    method: 'PUT',
    token: adminToken,
    body: {
      app_name: 'NexusHR',
      company_legal_name: 'NexusHR Systems Inc.',
      workweek_type: 'mon_sat',
    },
  });
  assert.equal(updateWw.status, 200);
  assert.equal(updateWw.data.branding.workweek_type, 'mon_sat');

  // Restore mon_fri so subsequent tests are unaffected
  await api('/settings/branding', {
    method: 'PUT',
    token: adminToken,
    body: { app_name: 'NexusHR', company_legal_name: 'NexusHR Systems Inc.', workweek_type: 'mon_fri' },
  });

  // 3. Salary revision history on compensation update
  const revUpdate = await api('/employees/4', {
    method: 'PUT',
    token: hrToken,
    body: { base_salary: 5300, shift_name: 'Morning (07:00-15:30)', revision_reason: 'Annual appraisal' },
  });
  assert.equal(revUpdate.status, 200);
  assert.equal(revUpdate.data.employee.shift_name, 'Morning (07:00-15:30)');

  const revHist = await api('/employees/4/revisions', { token: empToken });
  assert.equal(revHist.status, 200);
  assert.ok(revHist.data.revisions.length >= 1);
  assert.equal(revHist.data.revisions[0].new_base, 5300);

  // 4. Document vault upload & HR verification
  const docUp = await api('/documents', {
    method: 'POST',
    token: empToken,
    body: {
      doc_type: 'pan_tax',
      title: 'PAN Card',
      file_name: 'pan.png',
      file_data_url: 'data:image/png;base64,iVBORw0KGgo=',
    },
  });
  assert.equal(docUp.status, 201);

  const docVer = await api(`/documents/${docUp.data.document.id}/verify`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'verified' },
  });
  assert.equal(docVer.status, 200);
  assert.equal(docVer.data.document.status, 'verified');

  // 5. Salary advance & EMI auto-deduction in March 2026 payroll
  const advReq = await api('/advances', {
    method: 'POST',
    token: empToken,
    body: { amount: 1000, monthly_emi: 400, reason: 'Medical emergency' },
  });
  assert.equal(advReq.status, 201);
  const advId = advReq.data.advance.id;

  const hrApproveAdv = await api(`/advances/${advId}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'approved' },
  });
  assert.equal(hrApproveAdv.status, 403);

  const adminApproveAdv = await api(`/advances/${advId}/review`, {
    method: 'PATCH',
    token: adminToken,
    body: { decision: 'approved' },
  });
  assert.equal(adminApproveAdv.status, 200);

  const marDraft = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 3, cutoff_date: '2026-03-31' },
  });
  assert.equal(marDraft.status, 201);
  const davidMar = marDraft.data.items.find((i) => i.employee_code === 'EMP-004');
  assert.equal(davidMar.advance_deduction, 400);

  await api(`/payroll/runs/${marDraft.data.run.id}/finalize`, { method: 'POST', token: adminToken });
  await api(`/payroll/runs/${marDraft.data.run.id}/mark-paid`, { method: 'POST', token: adminToken });

  const advAfter = await api('/advances', { token: empToken });
  const updatedAdv = advAfter.data.advances.find((a) => a.id === advId);
  assert.equal(updatedAdv.remaining_balance, 600);
  assert.equal(updatedAdv.status, 'approved');

  // 6. Annual TDS & Payroll Report
  const annualRep = await api('/payroll/reports/annual?year=2026', { token: empToken });
  assert.equal(annualRep.status, 200);
  assert.equal(annualRep.data.rows.length, 1);
  assert.ok(annualRep.data.rows[0].ytd_advance >= 400);
});

test('Assets, onboarding checklists, org chart, celebrations, reviews, F&F & custom tax slabs', async () => {
  const adminLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'elena.admin@payflow.io', password: 'password123' },
  });
  const adminToken = adminLogin.data.token;

  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'david.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;
  const davidId = empLogin.data.user.id;

  // 1. Asset & Equipment Tracker
  const createAsset = await api('/assets', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'MacBook Pro 14 M3',
      category: 'laptop',
      serial_number: 'SN-MBP-9981',
      assigned_to: davidId,
      notes: 'Includes USB-C dock',
    },
  });
  assert.equal(createAsset.status, 201);
  assert.equal(createAsset.data.asset.status, 'assigned');
  const assetId = createAsset.data.asset.id;

  const empAssets = await api('/assets', { token: empToken });
  assert.equal(empAssets.status, 200);
  assert.ok(empAssets.data.assets.some((a) => a.id === assetId));

  const returnAsset = await api(`/assets/${assetId}`, {
    method: 'PATCH',
    token: hrToken,
    body: { assigned_to: null, status: 'available' },
  });
  assert.equal(returnAsset.status, 200);
  assert.equal(returnAsset.data.asset.status, 'available');
  assert.equal(returnAsset.data.asset.assigned_to, null);

  // 2. Onboarding auto-checklists, Org Chart & Birthday/Anniversary Celebrations
  const upcomingBday = new Date(Date.now() + 5 * 86400000);
  const dobStr = `1995-${String(upcomingBday.getMonth() + 1).padStart(2, '0')}-${String(upcomingBday.getDate()).padStart(2, '0')}`;

  const hireRes = await api('/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      email: 'new.exit.tester@payflow.io',
      password: 'password123',
      first_name: 'Neha',
      last_name: 'Kapoor',
      designation: 'QA Engineer',
      department_id: 1,
      role: 'employee',
      manager_id: davidId,
      date_of_birth: dobStr,
      join_date: '2026-01-10',
      base_salary: 4000,
      hra: 1000,
    },
  });
  assert.equal(hireRes.status, 201);
  const newEmpId = hireRes.data.employee.id;

  const onboardingTasks = await api(`/checklists?employee_id=${newEmpId}&checklist_type=onboarding`, {
    token: hrToken,
  });
  assert.equal(onboardingTasks.status, 200);
  assert.equal(onboardingTasks.data.tasks.length, 4);

  const toggleTask = await api(`/checklists/${onboardingTasks.data.tasks[0].id}/toggle`, {
    method: 'PATCH',
    token: hrToken,
  });
  assert.equal(toggleTask.status, 200);
  assert.equal(toggleTask.data.task.is_completed, 1);

  const orgChart = await api('/employees/org-chart', { token: empToken });
  assert.equal(orgChart.status, 200);
  const nehaNode = orgChart.data.nodes.find((n) => n.id === newEmpId);
  assert.equal(nehaNode.manager_id, davidId);

  const dashCelebrations = await api('/dashboard', { token: empToken });
  assert.equal(dashCelebrations.status, 200);
  assert.ok(Array.isArray(dashCelebrations.data.celebrations));
  assert.ok(
    dashCelebrations.data.celebrations.some(
      (c) => c.id === `birthday-${newEmpId}` && c.employee_name === 'Neha Kapoor'
    )
  );

  // 3. Performance Reviews & Goals
  const createGoal = await api('/reviews', {
    method: 'POST',
    token: empToken,
    body: {
      review_period: '2026-Q4',
      goal_title: 'Automate payroll regression suite',
      goal_description: 'Achieve 95% API coverage',
    },
  });
  assert.equal(createGoal.status, 201);
  const reviewId = createGoal.data.review.id;

  const selfReview = await api(`/reviews/${reviewId}/self`, {
    method: 'PATCH',
    token: empToken,
    body: { self_rating: 5, self_comments: 'All payroll edge cases covered' },
  });
  assert.equal(selfReview.status, 200);
  assert.equal(selfReview.data.review.status, 'self_submitted');

  const hrEval = await api(`/reviews/${reviewId}/evaluate`, {
    method: 'PATCH',
    token: hrToken,
    body: { manager_rating: 5, manager_comments: 'Strong execution and quality' },
  });
  assert.equal(hrEval.status, 200);
  assert.equal(hrEval.data.review.status, 'completed');
  assert.equal(hrEval.data.review.manager_rating, 5);

  // 4. Full & Final (F&F) Settlement
  const calcFnf = await api('/fnf/calculate', {
    method: 'POST',
    token: hrToken,
    body: {
      employee_id: newEmpId,
      last_working_date: '2026-04-15',
      other_adjustments: 500,
      notes: 'Gratuity / notice adjustment',
    },
  });
  assert.equal(calcFnf.status, 201);
  assert.equal(calcFnf.data.settlement.status, 'draft');
  assert.ok(calcFnf.data.settlement.prorated_salary > 0);
  assert.ok(calcFnf.data.settlement.net_settlement > 500);
  const fnfId = calcFnf.data.settlement.id;

  const hrFinalizeFnf = await api(`/fnf/${fnfId}/finalize`, { method: 'POST', token: hrToken });
  assert.equal(hrFinalizeFnf.status, 403);

  const adminFinalizeFnf = await api(`/fnf/${fnfId}/finalize`, { method: 'POST', token: adminToken });
  assert.equal(adminFinalizeFnf.status, 200);
  assert.equal(adminFinalizeFnf.data.settlement.status, 'finalized');

  // 5. Configurable Tax Slabs & Professional Tax (PT)
  const customSlabs = [
    { upto: 20000, rate: 0 },
    { upto: 50000, rate: 0.15 },
    { upto: null, rate: 0.25 },
  ];
  const updateTax = await api('/settings/branding', {
    method: 'PUT',
    token: adminToken,
    body: {
      app_name: 'NexusHR',
      company_legal_name: 'NexusHR Systems Inc.',
      tax_slabs_json: JSON.stringify(customSlabs),
      pt_threshold: 2000,
      pt_amount: 175,
    },
  });
  assert.equal(updateTax.status, 200);
  assert.equal(updateTax.data.branding.pt_amount, 175);

  const aprDraft = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 4, cutoff_date: '2026-03-31' },
  });
  assert.equal(aprDraft.status, 201);
  const davidApr = aprDraft.data.items.find((i) => i.employee_code === 'EMP-004');
  assert.equal(davidApr.professional_tax, 175);
  assert.ok(davidApr.tax_deduction > 0);
});

test('Tax declarations (TDS reduction), Shift Roster, HR Policy Handbook & Comp-Off leave credit', async () => {
  const hrLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'marcus.hr@payflow.io', password: 'password123' },
  });
  const hrToken = hrLogin.data.token;

  const empLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'david.eng@payflow.io', password: 'password123' },
  });
  const empToken = empLogin.data.token;
  const davidId = empLogin.data.user.id;

  // Baseline May 2026 payroll preview tax without declaration
  const mayBase = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 5, cutoff_date: '2026-04-30' },
  });
  assert.equal(mayBase.status, 201);
  const baseTax = mayBase.data.items.find((i) => i.employee_code === 'EMP-004').tax_deduction;

  // 1. Tax Regime & Investment Declaration (Old Regime exemptions reduce June 2026 TDS)
  const declRes = await api('/tax-declarations', {
    method: 'POST',
    token: empToken,
    body: {
      tax_year: 2026,
      regime: 'old',
      sec_80c: 20000,
      sec_80d: 5000,
      hra_exemption: 10000,
      other_exemptions: 0,
      notes: 'PPF and rent proofs',
    },
  });
  assert.equal(declRes.status, 201);
  assert.equal(declRes.data.declaration.status, 'pending');

  const verifyDecl = await api(`/tax-declarations/${declRes.data.declaration.id}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'verified' },
  });
  assert.equal(verifyDecl.status, 200);
  assert.equal(verifyDecl.data.declaration.status, 'verified');

  const junDraft = await api('/payroll/runs', {
    method: 'POST',
    token: hrToken,
    body: { year: 2026, month: 6, cutoff_date: '2026-05-31' },
  });
  assert.equal(junDraft.status, 201);
  const junTax = junDraft.data.items.find((i) => i.employee_code === 'EMP-004').tax_deduction;
  assert.ok(junTax < baseTax);

  // 2. Shift Roster & Shift Change Requests
  const assignShift = await api('/shifts/rosters', {
    method: 'POST',
    token: hrToken,
    body: {
      employee_id: davidId,
      shift_name: 'Evening (14:00-22:30)',
      effective_from: '2026-05-01',
      notes: 'May release rotation',
    },
  });
  assert.equal(assignShift.status, 201);

  const reqShift = await api('/shifts/requests', {
    method: 'POST',
    token: empToken,
    body: {
      requested_shift: 'Night (22:00-06:30)',
      effective_date: '2026-06-01',
      reason: 'US overlap sprint',
    },
  });
  assert.equal(reqShift.status, 201);

  const approveShift = await api(`/shifts/requests/${reqShift.data.request.id}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'approved' },
  });
  assert.equal(approveShift.status, 200);
  assert.equal(approveShift.data.request.status, 'approved');

  const shiftsAfter = await api('/shifts', { token: empToken });
  assert.equal(shiftsAfter.data.employees[0].shift_name, 'Night (22:00-06:30)');

  // 3. HR Policy Handbook & Digital Acknowledgment
  const seedPolicies = await api('/policies', { token: empToken });
  assert.equal(seedPolicies.status, 200);
  assert.ok(seedPolicies.data.policies.length >= 3);

  const createPol = await api('/policies', {
    method: 'POST',
    token: hrToken,
    body: {
      title: 'Hybrid Work Policy',
      category: 'hr',
      version: '1.1',
      summary: '3 days in-office hybrid schedule',
      content: 'Core collaboration hours are 11 AM to 4 PM.',
    },
  });
  assert.equal(createPol.status, 201);
  const polId = createPol.data.policy.id;

  const ackPol = await api(`/policies/${polId}/acknowledge`, {
    method: 'POST',
    token: empToken,
  });
  assert.equal(ackPol.status, 200);
  assert.equal(ackPol.data.acknowledged, true);

  const policiesAfter = await api('/policies', { token: empToken });
  const targetPol = policiesAfter.data.policies.find((p) => p.id === polId);
  assert.equal(targetPol.acknowledged_by_me, true);
  assert.equal(targetPol.ack_count, 1);

  // 4. Compensatory Off (Comp-Off) Claim & Leave Credit
  const balBefore = await api('/leave/balances?year=2026', { token: empToken });
  const annualBefore = balBefore.data.balances.find((b) => b.code === 'ANNUAL').allocated;

  // 2026-05-06 is a Wednesday -> should reject
  const badCompOff = await api('/comp-off', {
    method: 'POST',
    token: empToken,
    body: { worked_date: '2026-05-06', days_requested: 1, reason: 'Regular workday' },
  });
  assert.equal(badCompOff.status, 400);

  // 2026-05-03 is a Sunday -> should succeed
  const claimCompOff = await api('/comp-off', {
    method: 'POST',
    token: empToken,
    body: { worked_date: '2026-05-03', days_requested: 1, reason: 'Sunday prod maintenance' },
  });
  assert.equal(claimCompOff.status, 201);

  const approveCompOff = await api(`/comp-off/${claimCompOff.data.request.id}/review`, {
    method: 'PATCH',
    token: hrToken,
    body: { decision: 'approved' },
  });
  assert.equal(approveCompOff.status, 200);
  assert.equal(approveCompOff.data.request.status, 'approved');

  const balAfter = await api('/leave/balances?year=2026', { token: empToken });
  const annualAfter = balAfter.data.balances.find((b) => b.code === 'ANNUAL').allocated;
  assert.equal(annualAfter, annualBefore + 1);
});
