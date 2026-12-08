import { Router } from 'express';
import { createAuthMiddleware } from '../middleware/auth.js';
import { pad2 } from '../utils/dates.js';

export function createDashboardRouter(db) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const now = new Date();
    const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const currentYear = now.getFullYear();
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';

    const myBalances = db
      .prepare(
        `SELECT lb.*, lt.code, lt.name, lt.is_paid, lt.color,
                (lb.allocated - lb.used - lb.pending) AS available
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lb.year = ?
         ORDER BY lt.id`
      )
      .all(req.user.id, currentYear);

    const myTodayAttendance = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(req.user.id, today);

    const myLatestPayslip = db
      .prepare(
        `SELECT pi.*, pr.month, pr.year, pr.status AS run_status, pr.paid_at
         FROM payroll_items pi
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         WHERE pi.employee_id = ? AND pr.status IN ('finalized', 'paid')
         ORDER BY pr.year DESC, pr.month DESC
         LIMIT 1`
      )
      .get(req.user.id);

    const upcomingHolidays = db
      .prepare('SELECT * FROM company_holidays WHERE holiday_date >= ? ORDER BY holiday_date LIMIT 5')
      .all(today);

    const announcements = db
      .prepare(
        `SELECT a.*, (e.first_name || ' ' || e.last_name) AS author_name
         FROM announcements a
         LEFT JOIN employees e ON e.id = a.created_by
         ORDER BY a.pinned DESC, a.id DESC
         LIMIT 5`
      )
      .all();

    // Upcoming birthdays & work anniversaries within the next 30 days
    const activeStaff = db
      .prepare(
        `SELECT id, employee_code, first_name, last_name, join_date, date_of_birth, designation
         FROM employees WHERE status != 'terminated'`
      )
      .all();
    const celebrations = [];
    const todayDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    for (const emp of activeStaff) {
      const checkEvent = (dateStr, type) => {
        if (!dateStr || dateStr.length < 10) return;
        const [origY, m, d] = dateStr.split('-').map(Number);
        let nextEv = new Date(Date.UTC(todayDate.getUTCFullYear(), m - 1, d));
        if (nextEv < todayDate) {
          nextEv = new Date(Date.UTC(todayDate.getUTCFullYear() + 1, m - 1, d));
        }
        const diffDays = Math.round((nextEv - todayDate) / 86400000);
        if (diffDays >= 0 && diffDays <= 30) {
          const years = nextEv.getUTCFullYear() - origY;
          if (type === 'anniversary' && years <= 0) return;
          celebrations.push({
            id: `${type}-${emp.id}`,
            employee_name: `${emp.first_name} ${emp.last_name}`,
            designation: emp.designation,
            type,
            years,
            date: nextEv.toISOString().slice(0, 10),
            days_away: diffDays,
          });
        }
      };
      checkEvent(emp.join_date, 'anniversary');
      checkEvent(emp.date_of_birth, 'birthday');
    }
    celebrations.sort((a, b) => a.days_away - b.days_away);

    const myPendingLeaves = db
      .prepare(
        `SELECT lr.*, lt.name AS leave_type_name, lt.color
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.employee_id = ? AND lr.status = 'pending'
         ORDER BY lr.start_date`
      )
      .all(req.user.id);

    if (!isPrivileged) {
      return res.json({
        role: req.user.role,
        today,
        personal: {
          balances: myBalances,
          todayAttendance: myTodayAttendance || null,
          latestPayslip: myLatestPayslip || null,
          pendingLeaves: myPendingLeaves,
        },
        upcomingHolidays,
        announcements,
        celebrations: celebrations.slice(0, 8),
      });
    }

    const totalEmployees = db
      .prepare("SELECT COUNT(*) AS cnt FROM employees WHERE status != 'terminated'")
      .get().cnt;
    const pendingLeaveCount = db
      .prepare("SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'pending'")
      .get().cnt;
    const presentTodayCount = db
      .prepare("SELECT COUNT(*) AS cnt FROM attendance_records WHERE work_date = ? AND status != 'absent'")
      .get(today).cnt;
    const onLeaveTodayCount = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'approved' AND ? BETWEEN start_date AND end_date"
      )
      .get(today).cnt;

    const latestRun = db
      .prepare('SELECT * FROM payroll_runs ORDER BY year DESC, month DESC LIMIT 1')
      .get();

    const payrollTrend = db
      .prepare(
        `SELECT id, month, year, status, total_gross, total_deductions, total_net, employee_count
         FROM payroll_runs
         ORDER BY year DESC, month DESC
         LIMIT 6`
      )
      .all()
      .reverse();

    const departmentBreakdown = db
      .prepare(
        `SELECT d.id, d.name, d.code,
                COUNT(CASE WHEN e.status != 'terminated' THEN 1 END) AS headcount,
                COALESCE(SUM(CASE WHEN e.status != 'terminated' THEN (e.base_salary + e.hra + e.transport_allowance + e.special_allowance) ELSE 0 END), 0) AS monthly_cost
         FROM departments d
         LEFT JOIN employees e ON e.department_id = d.id
         GROUP BY d.id
         ORDER BY monthly_cost DESC`
      )
      .all();

    const pendingApprovals = db
      .prepare(
        `SELECT lr.*, lt.name AS leave_type_name, lt.code AS leave_code, lt.color,
                e.employee_code, (e.first_name || ' ' || e.last_name) AS employee_name,
                d.name AS department_name
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         JOIN employees e ON e.id = lr.employee_id
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE lr.status = 'pending'
         ORDER BY lr.created_at ASC
         LIMIT 8`
      )
      .all();

    res.json({
      role: req.user.role,
      today,
      kpis: {
        totalEmployees,
        pendingLeaveCount,
        presentTodayCount,
        onLeaveTodayCount,
        latestPayrollNet: latestRun?.total_net || 0,
        latestPayrollPeriod: latestRun ? `${latestRun.year}-${pad2(latestRun.month)}` : null,
        latestPayrollStatus: latestRun?.status || null,
      },
      payrollTrend,
      departmentBreakdown,
      pendingApprovals,
      upcomingHolidays,
      announcements,
      celebrations: celebrations.slice(0, 8),
      personal: {
        balances: myBalances,
        todayAttendance: myTodayAttendance || null,
        latestPayslip: myLatestPayslip || null,
        pendingLeaves: myPendingLeaves,
      },
    });
  });

  router.get('/notifications', (req, res) => {
    const isPrivileged = req.user.role === 'admin' || req.user.role === 'hr';
    const items = [];

    if (isPrivileged) {
      const pendingLeaves = db
        .prepare(
          `SELECT lr.id, lr.start_date, lr.days_count,
                  (e.first_name || ' ' || e.last_name) AS employee_name
           FROM leave_requests lr
           JOIN employees e ON e.id = lr.employee_id
           WHERE lr.status = 'pending'
           ORDER BY lr.created_at DESC
           LIMIT 5`
        )
        .all();
      for (const lr of pendingLeaves) {
        items.push({
          id: `leave-${lr.id}`,
          type: 'leave',
          tab: 'leave',
          title: `Leave request from ${lr.employee_name}`,
          detail: `${lr.days_count}d starting ${lr.start_date}`,
        });
      }

      const pendingClaims = db
        .prepare(
          `SELECT r.id, r.category, r.amount,
                  (e.first_name || ' ' || e.last_name) AS employee_name
           FROM reimbursements r
           JOIN employees e ON e.id = r.employee_id
           WHERE r.status = 'pending'
           ORDER BY r.created_at DESC
           LIMIT 5`
        )
        .all();
      for (const c of pendingClaims) {
        items.push({
          id: `reimb-${c.id}`,
          type: 'reimbursement',
          tab: 'reimbursements',
          title: `Expense claim from ${c.employee_name}`,
          detail: `${c.category} · ${c.amount}`,
        });
      }

      const pendingPayroll = db
        .prepare("SELECT id, month, year, status FROM payroll_runs WHERE status IN ('draft', 'finalized') ORDER BY year DESC, month DESC LIMIT 3")
        .all();
      for (const pr of pendingPayroll) {
        items.push({
          id: `payroll-${pr.id}`,
          type: 'payroll',
          tab: 'payroll',
          title:
            pr.status === 'draft'
              ? `Payroll ${pr.year}-${pad2(pr.month)} awaiting finalization`
              : `Payroll ${pr.year}-${pad2(pr.month)} finalized — ready to mark paid`,
          detail: `Status: ${pr.status}`,
        });
      }

      const openTickets = db
        .prepare(
          `SELECT id, ticket_code, subject, priority
           FROM support_tickets
           WHERE status IN ('open', 'in_progress')
           ORDER BY updated_at DESC
           LIMIT 5`
        )
        .all();
      for (const t of openTickets) {
        items.push({
          id: `support-${t.id}`,
          type: 'support',
          tab: 'support',
          title: `Support ${t.ticket_code}: ${t.subject}`,
          detail: `Priority: ${t.priority}`,
        });
      }
    }

    const myRecentLeaves = db
      .prepare(
        `SELECT id, status, start_date, days_count
         FROM leave_requests
         WHERE employee_id = ? AND status IN ('approved', 'rejected')
         ORDER BY reviewed_at DESC, id DESC
         LIMIT 3`
      )
      .all(req.user.id);
    for (const lr of myRecentLeaves) {
      items.push({
        id: `myleave-${lr.id}`,
        type: 'leave',
        tab: 'leave',
        title: `Your leave (${lr.start_date}) was ${lr.status}`,
        detail: `${lr.days_count} day(s)`,
      });
    }

    const myLatestPaid = db
      .prepare(
        `SELECT pi.id, pr.month, pr.year, pr.status
         FROM payroll_items pi
         JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
         WHERE pi.employee_id = ? AND pr.status IN ('finalized', 'paid')
         ORDER BY pr.year DESC, pr.month DESC
         LIMIT 1`
      )
      .get(req.user.id);
    if (myLatestPaid) {
      items.push({
        id: `payslip-${myLatestPaid.id}`,
        type: 'payslip',
        tab: 'payslips',
        title: `Payslip for ${myLatestPaid.year}-${pad2(myLatestPaid.month)} is available`,
        detail: `Status: ${myLatestPaid.status}`,
      });
    }

    res.json({ items, count: items.length });
  });

  return router;
}
