import React, { useEffect, useState } from 'react';
import { Plus, Check, X, Ban, CalendarDays, Trash2, SlidersHorizontal, List, Calendar, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { apiRequest, formatMonthYear } from '../api.js';

export default function LeavePage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const now = new Date();
  const [viewMode, setViewMode] = useState('table');
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balances, setBalances] = useState([]);
  const [requests, setRequests] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [applyModal, setApplyModal] = useState(false);
  const [applyForm, setApplyForm] = useState({
    leave_type_id: '',
    start_date: '2026-12-14',
    end_date: '2026-12-14',
    is_half_day: false,
    reason: '',
  });

  const [reviewModal, setReviewModal] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');

  const [holidayModal, setHolidayModal] = useState(false);
  const [holidayForm, setHolidayForm] = useState({
    start_date: '2026-12-31',
    end_date: '2026-12-31',
    name: '',
    skip_weekends: true,
  });

  const [policyModal, setPolicyModal] = useState(false);
  const [policyEdits, setPolicyEdits] = useState([]);

  const [compOffs, setCompOffs] = useState([]);
  const [compOffModal, setCompOffModal] = useState(false);
  const [compOffForm, setCompOffForm] = useState({
    worked_date: '2026-12-06',
    days_requested: 1,
    reason: '',
  });

  async function loadAll() {
    setError('');
    try {
      const q = statusFilter ? `?status=${statusFilter}` : '';
      const [typesRes, balRes, reqRes, holRes, coRes] = await Promise.all([
        apiRequest('/leave/types'),
        apiRequest('/leave/balances?year=2026'),
        apiRequest(`/leave/requests${q}`),
        apiRequest('/leave/holidays'),
        apiRequest('/comp-off'),
      ]);
      setLeaveTypes(typesRes.leaveTypes || []);
      setBalances(balRes.balances || []);
      setRequests(reqRes.requests || []);
      setHolidays(holRes.holidays || []);
      setCompOffs(coRes.requests || []);
      if (!applyForm.leave_type_id && typesRes.leaveTypes?.length) {
        setApplyForm((f) => ({ ...f, leave_type_id: typesRes.leaveTypes[0].id }));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  async function handleApplySubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/leave/requests', {
        method: 'POST',
        body: JSON.stringify(applyForm),
      });
      setApplyModal(false);
      setApplyForm((f) => ({ ...f, reason: '', is_half_day: false }));
      setSuccess('Leave request submitted for review.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReviewDecision(decision) {
    if (!reviewModal) return;
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/leave/requests/${reviewModal.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, review_notes: reviewNotes }),
      });
      setReviewModal(null);
      setReviewNotes('');
      setSuccess(`Leave request ${decision}.`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancel(id) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/leave/requests/${id}/cancel`, { method: 'PATCH' });
      setSuccess('Leave request cancelled and balance restored.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function estimateHolidayDays() {
    if (!holidayForm.start_date || !holidayForm.end_date || holidayForm.start_date > holidayForm.end_date) {
      return 0;
    }
    const [sy, sm, sd] = holidayForm.start_date.split('-').map(Number);
    const [ey, em, ed] = holidayForm.end_date.split('-').map(Number);
    let cur = new Date(Date.UTC(sy, sm - 1, sd));
    const end = new Date(Date.UTC(ey, em - 1, ed));
    let cnt = 0;
    while (cur <= end && cnt <= 61) {
      const day = cur.getUTCDay();
      if (!holidayForm.skip_weekends || (day !== 0 && day !== 6)) {
        cnt += 1;
      }
      cur = new Date(cur.getTime() + 86400000);
    }
    return cnt;
  }

  async function handleAddHoliday(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest('/leave/holidays', {
        method: 'POST',
        body: JSON.stringify(holidayForm),
      });
      setHolidayModal(false);
      setHolidayForm({
        start_date: '2026-12-31',
        end_date: '2026-12-31',
        name: '',
        skip_weekends: true,
      });
      setSuccess(`Added ${res.addedCount || 1} company holiday day(s).`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteHoliday(id) {
    setError('');
    try {
      await apiRequest(`/leave/holidays/${id}`, { method: 'DELETE' });
      setSuccess('Holiday removed.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function openPolicyModal() {
    setPolicyEdits(leaveTypes.map((lt) => ({ ...lt })));
    setPolicyModal(true);
  }

  async function handleSavePolicies(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await Promise.all(
        policyEdits.map((lt) =>
          apiRequest(`/leave/types/${lt.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              name: lt.name,
              annual_quota: Number(lt.annual_quota),
              is_paid: Boolean(lt.is_paid),
            }),
          })
        )
      );
      setPolicyModal(false);
      setSuccess('Leave policies and current-year allocations updated.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  const statusBadge = (s) => {
    if (s === 'approved') return 'badge-success';
    if (s === 'pending') return 'badge-warning';
    if (s === 'rejected') return 'badge-danger';
    return 'badge-neutral';
  };

  async function handleCompOffSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/comp-off', {
        method: 'POST',
        body: JSON.stringify({
          worked_date: compOffForm.worked_date,
          days_requested: Number(compOffForm.days_requested),
          reason: compOffForm.reason,
        }),
      });
      setCompOffModal(false);
      setCompOffForm({ worked_date: '2026-12-06', days_requested: 1, reason: '' });
      setSuccess('Comp-Off credit claim submitted for HR approval.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCompOffReview(id, decision) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/comp-off/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setSuccess(
        decision === 'approved'
          ? 'Comp-Off approved and credited to Annual Leave balance.'
          : 'Comp-Off claim rejected.'
      );
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function shiftCalendarMonth(delta) {
    let nextM = calMonth + delta;
    let nextY = calYear;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setCalYear(nextY);
    setCalMonth(nextM);
  }

  function buildCalendarCells() {
    const firstDayOfWeek = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ empty: true, key: `empty-start-${i}` });
    }
    const holidayMap = new Map(holidays.map((h) => [h.holiday_date, h.name]));
    const activeLeaves = requests.filter((r) => r.status === 'approved' || r.status === 'pending');

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayLeaves = activeLeaves.filter(
        (lr) => lr.start_date <= dateStr && lr.end_date >= dateStr
      );
      cells.push({
        empty: false,
        key: dateStr,
        day,
        dateStr,
        holidayName: holidayMap.get(dateStr) || null,
        leaves: dayLeaves,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ empty: true, key: `empty-end-${cells.length}` });
    }
    return cells;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {/* My Leave Balances */}
      <div className="grid grid-4">
        {balances.map((b) => {
          const pct = b.allocated > 0 ? Math.min(100, Math.round(((b.used + b.pending) / b.allocated) * 100)) : 0;
          return (
            <div key={b.id} className="card kpi-card">
              <div className="kpi-top">
                <span>{b.name}</span>
                <span className={`badge ${b.is_paid ? 'badge-success' : 'badge-danger'}`}>
                  {b.is_paid ? 'Paid' : 'Unpaid'}
                </span>
              </div>
              <div className="kpi-value num">
                {b.allocated > 0 ? `${b.available}d` : `${b.used}d`}
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%`, background: b.color }} />
              </div>
              <div className="kpi-meta num">
                {b.allocated > 0
                  ? `Allocated ${b.allocated} · Used ${b.used} · Pending ${b.pending}`
                  : `Used ${b.used} · Pending ${b.pending} (LOP)`}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid" style={{ gridTemplateColumns: viewMode === 'calendar' ? '1fr' : '2fr 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="toolbar" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <h3 className="card-title" style={{ marginRight: 4 }}>
                {isPrivileged ? 'Team & Personal Leaves' : 'My Leaves'}
              </h3>
              <div style={{ display: 'inline-flex', border: '1px solid var(--border-strong)', borderRadius: 6, overflow: 'hidden' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ borderRadius: 0 }}
                  onClick={() => setViewMode('table')}
                >
                  <List size={14} /> List
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === 'calendar' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ borderRadius: 0 }}
                  onClick={() => setViewMode('calendar')}
                >
                  <Calendar size={14} /> Team Calendar
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === 'compoff' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ borderRadius: 0 }}
                  onClick={() => setViewMode('compoff')}
                >
                  <Sparkles size={14} /> Comp-Off ({compOffs.length})
                </button>
              </div>
              {viewMode === 'table' && (
                <select
                  className="select"
                  style={{ width: 145 }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}
              {viewMode === 'calendar' && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => shiftCalendarMonth(-1)}>
                    <ChevronLeft size={14} />
                  </button>
                  <span style={{ fontWeight: 700, fontSize: 13.5, minWidth: 130, textAlign: 'center' }}>
                    {formatMonthYear(calYear, calMonth)}
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => shiftCalendarMonth(1)}>
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {isPrivileged && (
                <button type="button" className="btn btn-secondary" onClick={openPolicyModal}>
                  <SlidersHorizontal size={15} />
                  Policies
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setCompOffModal(true)}>
                <Sparkles size={15} />
                Claim Comp-Off
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setApplyModal(true)}>
                <Plus size={15} />
                Apply for Leave
              </button>
            </div>
          </div>

          {viewMode === 'compoff' ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {isPrivileged && <th>Employee</th>}
                    <th>Worked Date</th>
                    <th className="text-right">Credit (Days)</th>
                    <th>Reason</th>
                    <th>Status</th>
                    {isPrivileged && <th className="text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {compOffs.length === 0 ? (
                    <tr>
                      <td colSpan={isPrivileged ? 6 : 4} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                        No Comp-Off credit claims yet. Click "Claim Comp-Off" for weekend or holiday work.
                      </td>
                    </tr>
                  ) : (
                    compOffs.map((c) => (
                      <tr key={c.id}>
                        {isPrivileged && (
                          <td>
                            <div style={{ fontWeight: 600 }}>{c.employee_name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.employee_code}</div>
                          </td>
                        )}
                        <td className="num">{c.worked_date}</td>
                        <td className="text-right num" style={{ fontWeight: 700 }}>{c.days_requested}d</td>
                        <td>{c.reason}</td>
                        <td>
                          <span className={`badge ${statusBadge(c.status)}`}>{c.status}</span>
                        </td>
                        {isPrivileged && (
                          <td className="text-right">
                            {c.status === 'pending' ? (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-success btn-sm"
                                  onClick={() => handleCompOffReview(c.id, 'approved')}
                                  title="Approve & credit Annual Leave"
                                >
                                  <Check size={13} /> Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleCompOffReview(c.id, 'rejected')}
                                  title="Reject claim"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {c.reviewer_name ? `By ${c.reviewer_name}` : 'Reviewed'}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : viewMode === 'calendar' ? (
            <div className="calendar-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="calendar-head">{d}</div>
              ))}
              {buildCalendarCells().map((cell) =>
                cell.empty ? (
                  <div key={cell.key} className="calendar-cell muted" />
                ) : (
                  <div key={cell.key} className="calendar-cell">
                    <div className="num" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                      {cell.day}
                    </div>
                    {cell.holidayName && (
                      <div
                        className="calendar-pill"
                        style={{ background: 'var(--info-soft)', color: 'var(--info)' }}
                        title={cell.holidayName}
                      >
                        ★ {cell.holidayName}
                      </div>
                    )}
                    {cell.leaves.slice(0, 3).map((lr) => (
                      <div
                        key={lr.id}
                        className="calendar-pill"
                        style={{
                          background: lr.status === 'pending' ? 'var(--warning-soft)' : 'var(--primary-soft)',
                          color: lr.status === 'pending' ? 'var(--warning)' : 'var(--primary)',
                        }}
                        title={`${lr.employee_name} — ${lr.leave_type_name} (${lr.status})`}
                      >
                        {lr.employee_name.split(' ')[0]} · {lr.leave_code}
                      </div>
                    ))}
                    {cell.leaves.length > 3 && (
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        +{cell.leaves.length - 3} more
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {isPrivileged && <th>Employee</th>}
                  <th>Type</th>
                  <th>Dates</th>
                  <th className="text-right">Days</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={isPrivileged ? 7 : 6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      No leave requests found.
                    </td>
                  </tr>
                ) : (
                  requests.map((lr) => {
                    const canReview =
                      isPrivileged &&
                      lr.status === 'pending' &&
                      (lr.employee_id !== user.id || user.role === 'admin');
                    const canCancel =
                      lr.status === 'pending' && (lr.employee_id === user.id || isPrivileged);

                    return (
                      <tr key={lr.id}>
                        {isPrivileged && (
                          <td>
                            <div style={{ fontWeight: 600 }}>{lr.employee_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{lr.department_name}</div>
                          </td>
                        )}
                        <td>
                          <span style={{ fontWeight: 600, color: lr.color }}>{lr.leave_type_name}</span>
                          {!lr.is_paid && (
                            <div style={{ fontSize: 11, color: 'var(--danger)' }}>LOP impact</div>
                          )}
                        </td>
                        <td className="num">
                          {lr.start_date === lr.end_date
                            ? lr.start_date
                            : `${lr.start_date} → ${lr.end_date}`}
                          {lr.is_half_day ? ' (Half)' : ''}
                        </td>
                        <td className="text-right num" style={{ fontWeight: 600 }}>{lr.days_count}</td>
                        <td style={{ maxWidth: 220 }}>
                          <div>{lr.reason}</div>
                          {lr.review_notes && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              Note: {lr.review_notes}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${statusBadge(lr.status)}`}>{lr.status}</span>
                        </td>
                        <td className="text-right">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {canReview && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setReviewModal(lr);
                                  setReviewNotes('');
                                }}
                              >
                                Review
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleCancel(lr.id)}
                                title="Cancel Request"
                              >
                                <Ban size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          )}
        </div>

        {/* Company Holidays Card */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <CalendarDays size={16} />
              Company Holidays
            </h3>
            {isPrivileged && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHolidayModal(true)}>
                <Plus size={13} /> Add
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {holidays.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No company holidays added yet.</div>
            ) : (
              holidays.map((h) => (
                <div
                  key={h.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-subtle)',
                    fontSize: 13,
                    gap: 8,
                  }}
                >
                  <span style={{ fontWeight: 600, flex: 1 }}>{h.name}</span>
                  <span className="num" style={{ color: 'var(--text-muted)' }}>{h.holiday_date}</span>
                  {isPrivileged && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '3px 6px', color: 'var(--danger)' }}
                      onClick={() => handleDeleteHoliday(h.id)}
                      title="Delete Holiday"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Apply Leave Modal */}
      {applyModal && (
        <div className="modal-backdrop" onClick={() => setApplyModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Apply for Leave</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setApplyModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleApplySubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Leave Type</label>
                    <select
                      className="select"
                      required
                      value={applyForm.leave_type_id}
                      onChange={(e) => setApplyForm({ ...applyForm, leave_type_id: e.target.value })}
                    >
                      {leaveTypes.map((lt) => (
                        <option key={lt.id} value={lt.id}>
                          {lt.name} ({lt.is_paid ? 'Paid' : 'Unpaid / LOP'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Start Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={applyForm.start_date}
                      onChange={(e) =>
                        setApplyForm({
                          ...applyForm,
                          start_date: e.target.value,
                          end_date: applyForm.is_half_day ? e.target.value : applyForm.end_date < e.target.value ? e.target.value : applyForm.end_date,
                        })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">End Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      disabled={applyForm.is_half_day}
                      min={applyForm.start_date}
                      value={applyForm.is_half_day ? applyForm.start_date : applyForm.end_date}
                      onChange={(e) => setApplyForm({ ...applyForm, end_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={applyForm.is_half_day}
                        onChange={(e) =>
                          setApplyForm({
                            ...applyForm,
                            is_half_day: e.target.checked,
                            end_date: e.target.checked ? applyForm.start_date : applyForm.end_date,
                          })
                        }
                      />
                      Half-day leave (0.5 working day)
                    </label>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Reason</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      required
                      placeholder="Brief reason for leave..."
                      value={applyForm.reason}
                      onChange={(e) => setApplyForm({ ...applyForm, reason: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setApplyModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Leave Modal */}
      {reviewModal && (
        <div className="modal-backdrop" onClick={() => setReviewModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Review Leave Request</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReviewModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, fontSize: 13.5 }}>
                <div><strong>Employee:</strong> {reviewModal.employee_name}</div>
                <div><strong>Leave Type:</strong> {reviewModal.leave_type_name} ({reviewModal.days_count} day(s))</div>
                <div><strong>Dates:</strong> {reviewModal.start_date} to {reviewModal.end_date}</div>
                <div><strong>Reason:</strong> {reviewModal.reason}</div>
              </div>
              <div className="form-field">
                <label className="form-label">Review Notes (optional)</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Add approval or rejection comment..."
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-danger" onClick={() => handleReviewDecision('rejected')}>
                <X size={14} /> Reject
              </button>
              <button type="button" className="btn btn-success" onClick={() => handleReviewDecision('approved')}>
                <Check size={14} /> Approve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Holiday Modal */}
      {holidayModal && (
        <div className="modal-backdrop" onClick={() => setHolidayModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Company Holiday (Single or Multi-Day)</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHolidayModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddHoliday}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Start Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={holidayForm.start_date}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setHolidayForm({
                          ...holidayForm,
                          start_date: nextStart,
                          end_date: holidayForm.end_date < nextStart ? nextStart : holidayForm.end_date,
                        });
                      }}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">End Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      min={holidayForm.start_date}
                      value={holidayForm.end_date}
                      onChange={(e) => setHolidayForm({ ...holidayForm, end_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Holiday Name</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., Diwali Break / New Year Holidays"
                      value={holidayForm.name}
                      onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                    />
                  </div>
                  <div
                    className="form-field full"
                    style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={holidayForm.skip_weekends}
                        onChange={(e) => setHolidayForm({ ...holidayForm, skip_weekends: e.target.checked })}
                      />
                      Skip weekends (Sat & Sun)
                    </label>
                    <span className="badge badge-primary num">
                      Will add {estimateHolidayDays()} day(s)
                    </span>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setHolidayModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={estimateHolidayDays() === 0}>
                  Save Holiday(s)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Policies Modal */}
      {policyModal && (
        <div className="modal-backdrop" onClick={() => setPolicyModal(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Edit Leave Policies & Annual Quotas</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPolicyModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSavePolicies}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {policyEdits.map((lt, idx) => (
                  <div
                    key={lt.id}
                    className="form-grid"
                    style={{
                      gridTemplateColumns: '2fr 1fr 1fr',
                      alignItems: 'end',
                      padding: 12,
                      background: 'var(--bg-subtle)',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="form-field">
                      <label className="form-label">Leave Name ({lt.code})</label>
                      <input
                        className="input"
                        required
                        value={lt.name}
                        onChange={(e) => {
                          const next = [...policyEdits];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setPolicyEdits(next);
                        }}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Annual Quota (days)</label>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="0.5"
                        value={lt.annual_quota}
                        onChange={(e) => {
                          const next = [...policyEdits];
                          next[idx] = { ...next[idx], annual_quota: e.target.value };
                          setPolicyEdits(next);
                        }}
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Pay Treatment</label>
                      <select
                        className="select"
                        value={lt.is_paid ? '1' : '0'}
                        onChange={(e) => {
                          const next = [...policyEdits];
                          next[idx] = { ...next[idx], is_paid: e.target.value === '1' ? 1 : 0 };
                          setPolicyEdits(next);
                        }}
                      >
                        <option value="1">Paid Leave</option>
                        <option value="0">Unpaid (LOP)</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPolicyModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Policies
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {compOffModal && (
        <div className="modal-backdrop" onClick={() => setCompOffModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Claim Compensatory Off (Comp-Off)</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCompOffModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCompOffSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Weekend / Holiday Worked Date *</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={compOffForm.worked_date}
                      onChange={(e) => setCompOffForm({ ...compOffForm, worked_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Credit Days</label>
                    <select
                      className="select"
                      value={compOffForm.days_requested}
                      onChange={(e) => setCompOffForm({ ...compOffForm, days_requested: Number(e.target.value) })}
                    >
                      <option value={1}>Full Day (1.0 day)</option>
                      <option value={0.5}>Half Day (0.5 day)</option>
                    </select>
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label">Work Details / Reason *</label>
                  <textarea
                    className="input"
                    rows={3}
                    required
                    placeholder="e.g., Production deployment or client support on Sunday"
                    value={compOffForm.reason}
                    onChange={(e) => setCompOffForm({ ...compOffForm, reason: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setCompOffModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Submit Claim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
