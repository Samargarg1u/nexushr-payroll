import React, { useEffect, useState } from 'react';
import { LogIn, LogOut, Plus, Users, Download, X } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api.js';

export default function AttendancePage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [records, setRecords] = useState([]);
  const [todayState, setTodayState] = useState(null);
  const [remoteMode, setRemoteMode] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [markModal, setMarkModal] = useState(false);
  const [markForm, setMarkForm] = useState({
    employee_id: '',
    work_date: todayISO,
    clock_in: '09:00',
    clock_out: '17:30',
    status: 'present',
    notes: '',
  });

  const [bulkModal, setBulkModal] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    work_date: todayISO,
    department_id: '',
    clock_in: '09:00',
    clock_out: '17:30',
    status: 'present',
    notes: 'Bulk attendance entry',
  });

  async function loadAll() {
    setError('');
    try {
      const params = new URLSearchParams({ year: String(year), month: String(month) });
      if (employeeFilter) params.set('employee_id', employeeFilter);

      const reqs = [
        apiRequest(`/attendance?${params.toString()}`),
        apiRequest('/attendance/today'),
      ];
      if (isPrivileged) {
        reqs.push(apiRequest('/employees'));
        reqs.push(apiRequest('/employees/departments'));
      }

      const [attRes, todayRes, empRes, deptRes] = await Promise.all(reqs);
      setRecords(attRes.records || []);
      setTodayState(todayRes);
      if (deptRes?.departments) setDepartments(deptRes.departments);
      if (empRes?.employees) {
        setEmployees(empRes.employees);
        if (!markForm.employee_id && empRes.employees.length) {
          setMarkForm((f) => ({ ...f, employee_id: empRes.employees[0].id }));
        }
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, [year, month, employeeFilter]);

  async function handleClockIn() {
    setError('');
    setSuccess('');
    try {
      await apiRequest('/attendance/clock-in', {
        method: 'POST',
        body: JSON.stringify({ remote: remoteMode }),
      });
      setSuccess('Clocked in for today.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleClockOut() {
    setError('');
    setSuccess('');
    try {
      await apiRequest('/attendance/clock-out', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSuccess('Clocked out and hours logged.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMarkSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiRequest('/attendance/mark', {
        method: 'POST',
        body: JSON.stringify(markForm),
      });
      setMarkModal(false);
      setSuccess('Attendance record saved.');
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBulkSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest('/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify(bulkForm),
      });
      setBulkModal(false);
      setSuccess(`Updated attendance for ${res.updatedCount} employee(s).`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  const totalHours = records.reduce((s, r) => s + Number(r.hours_worked || 0), 0);
  const totalOvertime = records.reduce((s, r) => s + Number(r.overtime_hours || 0), 0);
  const lateCount = records.filter((r) => r.status === 'late').length;

  const statusBadge = (s) => {
    if (s === 'present') return 'badge-success';
    if (s === 'remote') return 'badge-info';
    if (s === 'late' || s === 'half_day') return 'badge-warning';
    return 'badge-danger';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid grid-4">
        <div className="card kpi-card">
          <div className="kpi-top"><span>Records This Period</span></div>
          <div className="kpi-value num">{records.length}</div>
          <div className="kpi-meta">{lateCount} late check-in(s)</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Total Hours Logged</span></div>
          <div className="kpi-value num">{totalHours.toFixed(1)}h</div>
          <div className="kpi-meta">Standard shift: 8.5h/day</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Overtime Hours</span></div>
          <div className="kpi-value num" style={{ color: 'var(--primary)' }}>{totalOvertime.toFixed(1)}h</div>
          <div className="kpi-meta">Paid at 1.5x basic hourly rate</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Today&apos;s Status</span></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            {!todayState?.myRecord ? (
              <>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={remoteMode} onChange={(e) => setRemoteMode(e.target.checked)} />
                  WFH
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleClockIn}>
                  <LogIn size={14} /> Clock In
                </button>
              </>
            ) : !todayState.myRecord.clock_out ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleClockOut}>
                <LogOut size={14} /> Clock Out ({todayState.myRecord.clock_in})
              </button>
            ) : (
              <span className="badge badge-success">
                Done ({todayState.myRecord.hours_worked}h)
              </span>
            )}
          </div>
          <div className="kpi-meta">{todayState?.today}</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select className="select" style={{ width: 140 }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}
                </option>
              ))}
            </select>

            <select className="select" style={{ width: 100 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
            </select>

            {isPrivileged && (
              <select
                className="select"
                style={{ width: 220 }}
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.first_name} {emp.last_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                downloadCsv(
                  `attendance-${year}-${String(month).padStart(2, '0')}.csv`,
                  ['Date', 'Code', 'Employee', 'Clock In', 'Clock Out', 'Hours', 'Overtime', 'Status', 'Notes'],
                  records.map((r) => [
                    r.work_date,
                    r.employee_code || user.employee_code,
                    r.employee_name || `${user.first_name} ${user.last_name}`,
                    r.clock_in || '',
                    r.clock_out || '',
                    r.hours_worked,
                    r.overtime_hours,
                    r.status,
                    r.notes || '',
                  ])
                )
              }
            >
              <Download size={15} />
              Export CSV
            </button>
            {isPrivileged && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setBulkModal(true)}>
                  <Users size={15} />
                  Bulk Mark
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setMarkModal(true)}>
                  <Plus size={15} />
                  Mark / Adjust Attendance
                </button>
              </>
            )}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {isPrivileged && <th>Employee</th>}
                <th>Clock In</th>
                <th>Clock Out</th>
                <th className="text-right">Hours</th>
                <th className="text-right">Overtime</th>
                <th>Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {records.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 8 : 7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No attendance records for this period.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id}>
                    <td className="num" style={{ fontWeight: 600 }}>{r.work_date}</td>
                    {isPrivileged && (
                      <td>
                        {r.employee_name}{' '}
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>({r.employee_code})</span>
                      </td>
                    )}
                    <td className="num">{r.clock_in || '—'}</td>
                    <td className="num">{r.clock_out || '—'}</td>
                    <td className="text-right num">{Number(r.hours_worked).toFixed(2)}h</td>
                    <td className="text-right num" style={{ color: r.overtime_hours > 0 ? 'var(--primary)' : 'inherit', fontWeight: r.overtime_hours > 0 ? 700 : 400 }}>
                      {r.overtime_hours > 0 ? `+${Number(r.overtime_hours).toFixed(2)}h` : '0.00h'}
                    </td>
                    <td>
                      <span className={`badge ${statusBadge(r.status)}`}>{r.status.replace('_', ' ')}</span>
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>{r.notes || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {markModal && (
        <div className="modal-backdrop" onClick={() => setMarkModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Mark / Adjust Attendance</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMarkModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleMarkSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Employee</label>
                    <select
                      className="select"
                      required
                      value={markForm.employee_id}
                      onChange={(e) => setMarkForm({ ...markForm, employee_id: e.target.value })}
                    >
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.first_name} {emp.last_name} ({emp.employee_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Work Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={markForm.work_date}
                      onChange={(e) => setMarkForm({ ...markForm, work_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Status</label>
                    <select
                      className="select"
                      value={markForm.status}
                      onChange={(e) => setMarkForm({ ...markForm, status: e.target.value })}
                    >
                      <option value="present">Present</option>
                      <option value="remote">Remote</option>
                      <option value="late">Late</option>
                      <option value="half_day">Half Day</option>
                      <option value="absent">Absent (LOP)</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Clock In (HH:MM)</label>
                    <input
                      className="input"
                      type="time"
                      disabled={markForm.status === 'absent'}
                      value={markForm.clock_in}
                      onChange={(e) => setMarkForm({ ...markForm, clock_in: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Clock Out (HH:MM)</label>
                    <input
                      className="input"
                      type="time"
                      disabled={markForm.status === 'absent'}
                      value={markForm.clock_out}
                      onChange={(e) => setMarkForm({ ...markForm, clock_out: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Notes</label>
                    <input
                      className="input"
                      value={markForm.notes}
                      onChange={(e) => setMarkForm({ ...markForm, notes: e.target.value })}
                      placeholder="Optional reason or shift note"
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setMarkModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bulkModal && (
        <div className="modal-backdrop" onClick={() => setBulkModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Bulk Mark Team Attendance</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBulkModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleBulkSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Work Date</label>
                    <input
                      className="input"
                      type="date"
                      required
                      value={bulkForm.work_date}
                      onChange={(e) => setBulkForm({ ...bulkForm, work_date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Target Department</label>
                    <select
                      className="select"
                      value={bulkForm.department_id}
                      onChange={(e) => setBulkForm({ ...bulkForm, department_id: e.target.value })}
                    >
                      <option value="">All Active Employees</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.headcount})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Status</label>
                    <select
                      className="select"
                      value={bulkForm.status}
                      onChange={(e) => setBulkForm({ ...bulkForm, status: e.target.value })}
                    >
                      <option value="present">Present</option>
                      <option value="remote">Remote</option>
                      <option value="half_day">Half Day</option>
                      <option value="absent">Absent (LOP)</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Clock In / Out</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input"
                        type="time"
                        disabled={bulkForm.status === 'absent'}
                        value={bulkForm.clock_in}
                        onChange={(e) => setBulkForm({ ...bulkForm, clock_in: e.target.value })}
                      />
                      <input
                        className="input"
                        type="time"
                        disabled={bulkForm.status === 'absent'}
                        value={bulkForm.clock_out}
                        onChange={(e) => setBulkForm({ ...bulkForm, clock_out: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Notes</label>
                    <input
                      className="input"
                      value={bulkForm.notes}
                      onChange={(e) => setBulkForm({ ...bulkForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBulkModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Apply to Selected Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
