import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarOff,
  Wallet,
  FileText,
  Receipt,
  UserCircle,
  ShieldAlert,
  LogOut,
  KeyRound,
  Settings,
  Bell,
  Sun,
  Moon,
  LifeBuoy,
  Banknote,
  FolderLock,
  BarChart3,
  Laptop,
  ClipboardCheck,
  Award,
  FileCheck2,
  Percent,
  CalendarClock,
  BookOpenCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from './BrandLogo.jsx';

export default function Layout({
  user,
  branding,
  theme,
  onToggleTheme,
  activeTab,
  onTabChange,
  onLogout,
  children,
  pageMeta,
}) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const isAdmin = user.role === 'admin';
  const [pwModal, setPwModal] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    apiRequest('/dashboard/notifications')
      .then((res) => setNotifications(res.items || []))
      .catch(() => {});
  }, [activeTab]);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'employees', label: 'Employees', icon: Users },
    { id: 'attendance', label: 'Attendance & Time', icon: Clock },
    { id: 'shifts', label: 'Shift Roster', icon: CalendarClock },
    { id: 'leave', label: 'Leave & Comp-Off', icon: CalendarOff },
    { id: 'reimbursements', label: 'Reimbursements', icon: Receipt },
    { id: 'advances', label: 'Advances & Loans', icon: Banknote },
    { id: 'tax-declarations', label: 'Tax Declarations', icon: Percent },
    { id: 'assets', label: 'Assets & Gear', icon: Laptop },
    { id: 'checklists', label: 'Checklists', icon: ClipboardCheck },
    { id: 'reviews', label: 'Performance & Goals', icon: Award },
    { id: 'policies', label: 'HR Policies', icon: BookOpenCheck },
    ...(isPrivileged ? [{ id: 'payroll', label: 'Payroll Runs', icon: Wallet }] : []),
    ...(isPrivileged ? [{ id: 'fnf', label: 'F&F Settlements', icon: FileCheck2 }] : []),
    { id: 'payslips', label: 'My Payslips', icon: FileText },
    { id: 'reports', label: 'Annual Reports', icon: BarChart3 },
    { id: 'documents', label: 'Document Vault', icon: FolderLock },
    { id: 'support', label: 'Contact & Support', icon: LifeBuoy },
    { id: 'profile', label: 'My Profile', icon: UserCircle },
    ...(isAdmin ? [{ id: 'audit', label: 'Audit Logs', icon: ShieldAlert }] : []),
    ...(isAdmin ? [{ id: 'settings', label: 'Company Branding', icon: Settings }] : []),
  ];

  const initials = `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase();

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (pwForm.newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      setPwSuccess('Password updated successfully.');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <BrandLogo branding={branding} size={36} />
          <div>
            <div className="brand-title">{branding?.app_name || 'NexusHR'}</div>
            <div className="brand-sub">{branding?.tagline || 'Workforce, Payroll & Leave Suite'}</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => onTabChange(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="avatar">{initials}</div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: '#fff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {user.first_name} {user.last_name}
              </div>
              <div style={{ fontSize: 11.5, color: '#a7f3d0', textTransform: 'capitalize' }}>
                {user.role} · {user.employee_code}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="nav-item"
            style={{ padding: '7px 10px', marginBottom: 4 }}
            onClick={() => {
              setPwError('');
              setPwSuccess('');
              setPwModal(true);
            }}
          >
            <KeyRound size={15} />
            <span>Change Password</span>
          </button>
          <button
            type="button"
            className="nav-item"
            style={{ color: '#fca5a5', padding: '7px 10px' }}
            onClick={onLogout}
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar no-print">
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title">{pageMeta.title}</h1>
            <p className="page-subtitle">{pageMeta.subtitle}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span className="badge badge-primary">{user.department_name || 'Organization'}</span>
            <span className="badge badge-neutral">{user.designation}</span>

            <button
              type="button"
              className={`btn btn-sm ${activeTab === 'support' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onTabChange('support')}
              title="Open Contact & Support Helpdesk"
            >
              <LifeBuoy size={14} />
              <span>Contact & Support</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setNotifOpen((o) => !o)}
                title="Notifications"
              >
                <Bell size={16} />
                {notifications.length > 0 && (
                  <span className="notif-badge">{notifications.length}</span>
                )}
              </button>

              {notifOpen && (
                <div className="notif-popover">
                  <div
                    style={{
                      padding: '10px 14px',
                      borderBottom: '1px solid var(--border)',
                      fontWeight: 700,
                      fontSize: 13,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Notifications</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 2 }}
                      onClick={() => setNotifOpen(false)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                        All caught up — no new alerts.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="notif-item"
                          onClick={() => {
                            setNotifOpen(false);
                            if (n.tab) onTabChange(n.tab);
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{n.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            {n.detail}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      {pwModal && (
        <div className="modal-backdrop" onClick={() => setPwModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Change Password</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPwModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleChangePassword}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {pwError && <div className="alert alert-error" style={{ marginBottom: 0 }}>{pwError}</div>}
                {pwSuccess && <div className="alert alert-success" style={{ marginBottom: 0 }}>{pwSuccess}</div>}
                <div className="form-field">
                  <label className="form-label">Current Password</label>
                  <input
                    className="input"
                    type="password"
                    required
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">New Password (min 6 chars)</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Confirm New Password</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={pwForm.confirmPassword}
                    onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPwModal(false)}>
                  Close
                </button>
                <button type="submit" className="btn btn-primary" disabled={pwSaving}>
                  {pwSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
