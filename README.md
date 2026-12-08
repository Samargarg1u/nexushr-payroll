# PayFlow HR — Employee Payroll, Attendance & Leave Management System

A full-stack working software application built with **React**, **Node.js / Express**, and **SQLite** (`node:sqlite` built-in in Node 24).

## Features

- **Workspace Setup & Role-Based Access Control (`admin`, `hr`, `employee`)**
  - First-run **Initial Administrator Setup** creates your organization's primary Admin account cleanly with encrypted bcrypt password hashing and JWT authentication.
  - Self-service **Change Password** from the sidebar and explicit initial passwords when onboarding new employees.
  - Strict role guards: peer compensation details and payroll processing are hidden from regular employees.
- **Employee Directory, Departments & Compensation Management**
  - Search and filter by department, status, and role; create departments directly from the UI.
  - Onboard employees (auto-generates `EMP-XXX` codes and initializes annual leave balances).
  - Configure monthly compensation (`base_salary`, `hra`, `transport_allowance`, `special_allowance`, `pf_rate`, `health_insurance`).
- **Attendance & Time Tracking**
  - Employee daily Clock-In (Office or Remote/WFH) and Clock-Out with automatic work hours and overtime calculation (`> 8.5h/day`).
  - HR/Admin manual attendance marking and monthly timesheet filtering.
- **Leave Management & Holidays**
  - Annual, Sick, Casual, and Unpaid (LOP) leave types with real-time balance tracking (`allocated`, `used`, `pending`, `available`).
  - Working-day calculation excluding weekends and company holidays, half-day support, overlap detection, and balance enforcement.
  - HR/Admin approval/rejection workflow, holiday management, and employee cancellation for pending requests.
- **Payroll Engine & Printable Payslips**
  - Monthly payroll preview and draft generation combining attendance, overtime (`1.5x` basic hourly rate), paid leaves, LOP deductions, PF, progressive income tax (TDS), professional tax, and health insurance.
  - Per-employee bonus and deduction adjustments on draft runs, followed by `Finalize` and `Mark Paid` transitions.
  - Print/PDF-ready formal payslip view (`window.print()`).

## Running Locally

```bash
# 1. Install dependencies (if not already installed)
npm run install:all

# 2. Run automated unit & API integration tests
npm test

# 3. Build frontend & start the unified app on http://localhost:4001
npm run build
npm start
```

Or run backend and frontend dev servers separately:

```bash
npm run dev:server   # API on http://localhost:4001
npm run dev:client   # Vite dev server on http://localhost:5173
```

If using VS Code **Go Live** (Live Server), `.vscode/settings.json` is configured for port `4000` serving `/client/dist` and proxying `/api` to `http://localhost:4001/api`.

*(Optional: to populate sample data into a fresh database for testing, run `npm --prefix server run seed`.)*
