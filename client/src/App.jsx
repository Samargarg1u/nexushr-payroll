import React, { useEffect, useState } from 'react';
import { apiRequest, getToken, setToken, setActiveCurrency } from './api.js';
import LoginView from './components/LoginView.jsx';
import Layout from './components/Layout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import EmployeesPage from './pages/EmployeesPage.jsx';
import AttendancePage from './pages/AttendancePage.jsx';
import LeavePage from './pages/LeavePage.jsx';
import ReimbursementsPage from './pages/ReimbursementsPage.jsx';
import AdvancesPage from './pages/AdvancesPage.jsx';
import DocumentsPage from './pages/DocumentsPage.jsx';
import AssetsPage from './pages/AssetsPage.jsx';
import ChecklistsPage from './pages/ChecklistsPage.jsx';
import FnfPage from './pages/FnfPage.jsx';
import ReviewsPage from './pages/ReviewsPage.jsx';
import TaxDeclarationsPage from './pages/TaxDeclarationsPage.jsx';
import ShiftsPage from './pages/ShiftsPage.jsx';
import PoliciesPage from './pages/PoliciesPage.jsx';
import PayrollPage from './pages/PayrollPage.jsx';
import PayslipsPage from './pages/PayslipsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import SupportPage from './pages/SupportPage.jsx';
import AuditLogsPage from './pages/AuditLogsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

const THEME_KEY = 'nexushr_theme';

const DEFAULT_BRANDING = {
  app_name: 'NexusHR',
  company_legal_name: 'NexusHR Systems Inc.',
  tagline: 'Workforce, Payroll & Leave Suite',
  logo_data_url: null,
  currency_code: 'INR',
  standard_shift_hours: 8.5,
  overtime_multiplier: 1.5,
};

const PAGE_META = {
  dashboard: {
    title: 'Workspace Overview',
    subtitle: 'Real-time summary of attendance, leave approvals, and payroll cycles',
  },
  employees: {
    title: 'Employee Directory',
    subtitle: 'Manage staff profiles, departments, roles, and compensation structures',
  },
  attendance: {
    title: 'Attendance & Time Tracking',
    subtitle: 'Daily clock-in/out logs, remote work status, and overtime hours',
  },
  leave: {
    title: 'Leave & Comp-Off Management',
    subtitle: 'Track leave balances, view team calendar, claim Comp-Off credits, and manage approvals',
  },
  shifts: {
    title: 'Shift Roster & Schedule Requests',
    subtitle: 'Assign team shift rotations and review employee shift change requests',
  },
  reimbursements: {
    title: 'Expense Reimbursements',
    subtitle: 'Submit and approve travel, medical, and equipment reimbursement claims',
  },
  advances: {
    title: 'Salary Advances & Loans',
    subtitle: 'Request salary advances and track automatic monthly EMI deductions',
  },
  'tax-declarations': {
    title: 'Tax Regime & Investment Declarations',
    subtitle: 'Select Old or New Tax Regime and verify 80C, 80D, and HRA exemptions',
  },
  assets: {
    title: 'Asset & Equipment Tracker',
    subtitle: 'Manage laptops, monitors, access badges, and employee hardware assignments',
  },
  checklists: {
    title: 'Onboarding & Exit Checklists',
    subtitle: 'Track mandatory HR, IT, and employee tasks during joining or separation',
  },
  reviews: {
    title: 'Performance Goals & Appraisals',
    subtitle: 'Set OKR goals, submit self-assessments, and record manager evaluations',
  },
  policies: {
    title: 'HR Policy Handbook & Compliance',
    subtitle: 'Publish company policies and track digital employee acknowledgments',
  },
  fnf: {
    title: 'Full & Final (F&F) Settlements',
    subtitle: 'Compute prorated pay, leave encashment, and advance recovery for exiting staff',
  },
  payroll: {
    title: 'Payroll Processing',
    subtitle: 'Generate monthly runs, apply adjustments, finalize, and disburse',
  },
  payslips: {
    title: 'My Payslips',
    subtitle: 'Inspect and print your monthly earnings and statutory deductions',
  },
  reports: {
    title: 'Annual Payroll & TDS Reports',
    subtitle: 'Year-to-date earnings, tax deductions, and bank payout advice sheets',
  },
  documents: {
    title: 'Employee Document Vault',
    subtitle: 'Upload, verify, and download ID proofs, offer letters, and tax files',
  },
  support: {
    title: 'Contact & Support Helpdesk',
    subtitle: 'Submit support tickets, track resolutions, and reach HR/Admin support',
  },
  profile: {
    title: 'My Profile',
    subtitle: 'View your employment record, compensation package, and payout info',
  },
  audit: {
    title: 'System Audit Logs',
    subtitle: 'Track logins, salary updates, leave approvals, and payroll actions',
  },
  settings: {
    title: 'Company Branding & Rules',
    subtitle: 'Customize workspace name, logo, currency, shift hours, and overtime rate',
  },
};

export default function App() {
  const [user, setUser] = useState(null);
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light');
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    apiRequest('/settings/branding')
      .then((res) => {
        if (res.branding) {
          setBranding(res.branding);
          setActiveCurrency(res.branding.currency_code || 'INR');
        }
      })
      .catch(() => {});

    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiRequest('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    setActiveCurrency(branding.currency_code || 'INR');
    document.title = `${branding.app_name || 'NexusHR'} — ${branding.tagline || 'Workforce, Payroll & Leave Suite'}`;
  }, [branding]);

  function handleLogin(token, loggedInUser) {
    setToken(token);
    setUser(loggedInUser);
    setActiveTab('dashboard');
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
  }

  function handleToggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  if (checkingAuth) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Loading {branding.app_name}...
      </div>
    );
  }

  if (!user) {
    return <LoginView branding={branding} onLogin={handleLogin} />;
  }

  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const isAdmin = user.role === 'admin';
  let safeTab = activeTab;
  if ((safeTab === 'payroll' || safeTab === 'fnf') && !isPrivileged) safeTab = 'dashboard';
  if ((safeTab === 'settings' || safeTab === 'audit') && !isAdmin) safeTab = 'dashboard';

  return (
    <Layout
      user={user}
      branding={branding}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      activeTab={safeTab}
      onTabChange={setActiveTab}
      onLogout={handleLogout}
      pageMeta={PAGE_META[safeTab]}
    >
      {safeTab === 'dashboard' && <DashboardPage user={user} branding={branding} onNavigate={setActiveTab} />}
      {safeTab === 'employees' && <EmployeesPage user={user} branding={branding} />}
      {safeTab === 'attendance' && <AttendancePage user={user} />}
      {safeTab === 'shifts' && <ShiftsPage user={user} />}
      {safeTab === 'leave' && <LeavePage user={user} />}
      {safeTab === 'reimbursements' && <ReimbursementsPage user={user} />}
      {safeTab === 'advances' && <AdvancesPage user={user} />}
      {safeTab === 'tax-declarations' && <TaxDeclarationsPage user={user} />}
      {safeTab === 'assets' && <AssetsPage user={user} />}
      {safeTab === 'checklists' && <ChecklistsPage user={user} />}
      {safeTab === 'reviews' && <ReviewsPage user={user} />}
      {safeTab === 'policies' && <PoliciesPage user={user} />}
      {safeTab === 'payroll' && isPrivileged && <PayrollPage user={user} branding={branding} />}
      {safeTab === 'fnf' && isPrivileged && <FnfPage user={user} branding={branding} />}
      {safeTab === 'payslips' && <PayslipsPage user={user} branding={branding} />}
      {safeTab === 'reports' && <ReportsPage user={user} />}
      {safeTab === 'documents' && <DocumentsPage user={user} />}
      {safeTab === 'support' && <SupportPage user={user} branding={branding} />}
      {safeTab === 'profile' && <ProfilePage user={user} onUserUpdated={setUser} />}
      {safeTab === 'audit' && isAdmin && <AuditLogsPage />}
      {safeTab === 'settings' && isAdmin && (
        <SettingsPage branding={branding} onBrandingUpdated={setBranding} />
      )}
    </Layout>
  );
}
