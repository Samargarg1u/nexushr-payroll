import React, { useEffect, useState } from 'react';
import {
  Users,
  Clock,
  CalendarClock,
  Wallet,
  Check,
  X,
  LogIn,
  LogOut,
  Calendar,
  FileText,
  Megaphone,
  Plus,
  Trash2,
  Cake,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatMonthYear } from '../api.js';
import PayslipModal from '../components/PayslipModal.jsx';

export default function DashboardPage({ user, branding, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [remoteMode, setRemoteMode] = useState(false);
  const [selectedPayslip, setSelectedPayslip] = useState(null);
  const [noticeModal, setNoticeModal] = useState(false);
  const [noticeForm, setNoticeForm] = useState({ title: '', message: '', priority: 'normal' });

  const isPrivileged = user.role === 'admin' || user.role === 'hr';

  async function loadDashboard() {
    try {
      const res = await apiRequest('/dashboard');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleClockIn() {
    setError('');
    setActionMsg('');
    try {
      await apiRequest('/attendance/clock-in', {
        method: 'POST',
        body: JSON.stringify({ remote: remoteMode }),
      });
      setActionMsg('Clocked in successfully.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleClockOut() {
    setError('');
    setActionMsg('');
    try {
      await apiRequest('/attendance/clock-out', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setActionMsg('Clocked out successfully.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleQuickReview(id, decision) {
    setError('');
    try {
      await apiRequest(`/leave/requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setActionMsg(`Leave request ${decision}.`);
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function openLatestPayslip() {
    const slip = data?.personal?.latestPayslip;
    if (!slip) return;
    try {
      const res = await apiRequest(`/payroll/items/${slip.id}/payslip`);
      setSelectedPayslip(res.payslip);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePostAnnouncement(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/announcements', {
        method: 'POST',
        body: JSON.stringify(noticeForm),
      });
      setNoticeModal(false);
      setNoticeForm({ title: '', message: '', priority: 'normal' });
      setActionMsg('Announcement posted to company notice board.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteAnnouncement(id) {
    setError('');
    try {
      await apiRequest(`/announcements/${id}`, { method: 'DELETE' });
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <div className="card">Loading dashboard...</div>;
  if (!data) return <div className="alert alert-error">{error || 'Unable to load dashboard'}</div>;

  const todayAtt = data.personal?.todayAttendance;
  const maxTrendGross = Math.max(
    1,
    ...(data.payrollTrend || []).map((r) => Number(r.total_gross || 0))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {actionMsg && <div className="alert alert-success">{actionMsg}</div>}

      {/* Personal Quick Bar */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            TODAY · {data.today}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
            Welcome back, {user.first_name}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            {!todayAtt
              ? 'You have not clocked in yet today.'
              : todayAtt.clock_out
              ? `Shift complete: ${todayAtt.clock_in} – ${todayAtt.clock_out} (${todayAtt.hours_worked} hrs)`
              : `Clocked in at ${todayAtt.clock_in} (${todayAtt.status})`}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {!todayAtt && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={remoteMode}
                  onChange={(e) => setRemoteMode(e.target.checked)}
                />
                Remote / WFH
              </label>
              <button type="button" className="btn btn-primary" onClick={handleClockIn}>
                <LogIn size={15} />
                Clock In
              </button>
            </>
          )}
          {todayAtt && !todayAtt.clock_out && (
            <button type="button" className="btn btn-danger" onClick={handleClockOut}>
              <LogOut size={15} />
              Clock Out
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('leave')}>
            <Calendar size={15} />
            Request Leave
          </button>
          {data.personal?.latestPayslip && (
            <button type="button" className="btn btn-secondary" onClick={openLatestPayslip}>
              <FileText size={15} />
              Latest Payslip ({formatCurrency(data.personal.latestPayslip.net_pay)})
            </button>
          )}
        </div>
      </div>

      {/* Admin/HR KPIs */}
      {isPrivileged && data.kpis && (
        <div className="grid grid-4">
          <div className="card kpi-card">
            <div className="kpi-top">
              <span>Active Employees</span>
              <div className="kpi-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <Users size={18} />
              </div>
            </div>
            <div className="kpi-value num">{data.kpis.totalEmployees}</div>
            <div className="kpi-meta">Across {data.departmentBreakdown.length} departments</div>
          </div>

          <div className="card kpi-card">
            <div className="kpi-top">
              <span>Present Today</span>
              <div className="kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
                <Clock size={18} />
              </div>
            </div>
            <div className="kpi-value num">{data.kpis.presentTodayCount}</div>
            <div className="kpi-meta">{data.kpis.onLeaveTodayCount} on approved leave today</div>
          </div>

          <div className="card kpi-card">
            <div className="kpi-top">
              <span>Pending Leave Requests</span>
              <div className="kpi-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                <CalendarClock size={18} />
              </div>
            </div>
            <div className="kpi-value num">{data.kpis.pendingLeaveCount}</div>
            <div className="kpi-meta">Awaiting HR/Admin review</div>
          </div>

          <div className="card kpi-card">
            <div className="kpi-top">
              <span>Latest Payroll Net</span>
              <div className="kpi-icon" style={{ background: 'var(--info-soft)', color: 'var(--info)' }}>
                <Wallet size={18} />
              </div>
            </div>
            <div className="kpi-value num">{formatCurrency(data.kpis.latestPayrollNet)}</div>
            <div className="kpi-meta">
              {data.kpis.latestPayrollPeriod
                ? `${data.kpis.latestPayrollPeriod} · ${data.kpis.latestPayrollStatus}`
                : 'No payroll runs yet'}
            </div>
          </div>
        </div>
      )}

      {/* Admin/HR Charts & Pending Approvals */}
      {isPrivileged && (
        <div className="grid grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Monthly Payroll Trend</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('payroll')}>
                Open Payroll
              </button>
            </div>
            {data.payrollTrend?.length ? (
              <>
                <div className="chart-bars">
                  {data.payrollTrend.map((run) => {
                    const grossH = Math.max(10, Math.round((run.total_gross / maxTrendGross) * 124));
                    const netH = Math.max(10, Math.round((run.total_net / maxTrendGross) * 124));
                    return (
                      <div key={run.id} className="chart-col">
                        <div className="chart-bar-pair">
                          <div
                            className="chart-bar"
                            title={`Gross: ${formatCurrency(run.total_gross)}`}
                            style={{ height: grossH, background: '#99f6e4' }}
                          />
                          <div
                            className="chart-bar"
                            title={`Net: ${formatCurrency(run.total_net)}`}
                            style={{ height: netH, background: 'var(--primary)' }}
                          />
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>
                          {formatMonthYear(run.year, run.month).split(' ')[0].slice(0, 3)} {run.year}
                        </div>
                        <div className="num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {formatCurrency(run.total_net)}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                  <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#99f6e4', borderRadius: 2, marginRight: 5 }} />Gross</span>
                  <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'var(--primary)', borderRadius: 2, marginRight: 5 }} />Net Pay</span>
                </div>
              </>
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No payroll runs generated yet.</p>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Pending Leave Approvals</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('leave')}>
                View All
              </button>
            </div>
            {data.pendingApprovals?.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.pendingApprovals.map((lr) => (
                  <div
                    key={lr.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {lr.employee_name}{' '}
                        <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                          · {lr.leave_type_name} ({lr.days_count}d)
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {lr.start_date} to {lr.end_date} · {lr.reason}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        title="Approve"
                        onClick={() => handleQuickReview(lr.id, 'approved')}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        title="Reject"
                        onClick={() => handleQuickReview(lr.id, 'rejected')}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>All leave requests are caught up.</p>
            )}
          </div>
        </div>
      )}

      {/* Company Notice Board */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Megaphone size={16} color="var(--primary)" />
            Company Notice Board
          </h3>
          {isPrivileged && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNoticeModal(true)}>
              <Plus size={14} /> Post Announcement
            </button>
          )}
        </div>
        {data.announcements?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {data.announcements.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: a.priority === 'urgent' ? 'var(--danger-soft)' : 'var(--bg-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{a.title}</span>
                    <span
                      className={`badge ${
                        a.priority === 'urgent'
                          ? 'badge-danger'
                          : a.priority === 'important'
                          ? 'badge-warning'
                          : 'badge-primary'
                      }`}
                    >
                      {a.priority}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{a.message}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                    Posted by {a.author_name || 'Admin'} · {a.created_at}
                  </div>
                </div>
                {isPrivileged && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => handleDeleteAnnouncement(a.id)}
                    title="Delete Announcement"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            No company announcements yet.
          </p>
        )}
      </div>

      {/* Personal Leave Balances + Holidays (+ Dept breakdown for HR) */}
      <div className={`grid ${isPrivileged ? 'grid-3' : 'grid-2'}`}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">My Leave Balances</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('leave')}>
              Manage
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(data.personal?.balances || []).map((b) => {
              const pct = b.allocated > 0 ? Math.min(100, Math.round(((b.used + b.pending) / b.allocated) * 100)) : 0;
              return (
                <div key={b.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{b.name}</span>
                    <span className="num" style={{ color: 'var(--text-secondary)' }}>
                      {b.allocated > 0 ? `${b.available} / ${b.allocated} left` : `${b.used} used`}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%`, background: b.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {isPrivileged && (
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Department Payroll Base</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.departmentBreakdown.map((dept) => (
                <div
                  key={dept.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 13.5,
                    paddingBottom: 8,
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{dept.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{dept.headcount} active staff</div>
                  </div>
                  <div className="num" style={{ fontWeight: 700 }}>{formatCurrency(dept.monthly_cost)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Upcoming Holidays</h3>
          </div>
          {data.upcomingHolidays?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.upcomingHolidays.map((h) => (
                <div
                  key={h.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    background: 'var(--bg-subtle)',
                    borderRadius: 6,
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{h.name}</span>
                  <span className="badge badge-info num">{h.holiday_date}</span>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No upcoming holidays scheduled.</p>
          )}
        </div>
      </div>

      {/* Upcoming Birthdays & Work Anniversaries */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cake size={16} color="var(--primary)" />
            Upcoming Celebrations (Next 30 Days)
          </h3>
        </div>
        {data.celebrations?.length ? (
          <div className="grid grid-3">
            {data.celebrations.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{c.employee_name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {c.type === 'anniversary'
                      ? `${c.years} Year Work Anniversary`
                      : 'Birthday'}
                  </div>
                </div>
                <span className="badge badge-primary num">
                  {c.days_away === 0 ? 'Today!' : `In ${c.days_away}d`}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
            No birthdays or work anniversaries in the next 30 days.
          </p>
        )}
      </div>

      <PayslipModal payslip={selectedPayslip} branding={branding} onClose={() => setSelectedPayslip(null)} />

      {noticeModal && (
        <div className="modal-backdrop" onClick={() => setNoticeModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Post Company Announcement</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNoticeModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handlePostAnnouncement}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label">Title</label>
                  <input
                    className="input"
                    required
                    placeholder="e.g., Q4 Town Hall / New Holiday Schedule"
                    value={noticeForm.title}
                    onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Priority</label>
                  <select
                    className="select"
                    value={noticeForm.priority}
                    onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value })}
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Announcement Message</label>
                  <textarea
                    className="textarea"
                    rows={4}
                    required
                    value={noticeForm.message}
                    onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setNoticeModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
