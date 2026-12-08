import { useState, useEffect, useCallback } from 'react';
import { ClipboardCheck, CheckSquare, Square, Plus, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../api';

export default function ChecklistsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [empFilter, setEmpFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({ employee_id: '', checklist_type: 'onboarding' });

  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ employee_id: '', checklist_type: 'onboarding', task_title: '', owner_role: 'hr' });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (isPrivileged && empFilter) qs.set('employee_id', empFilter);
      if (typeFilter) qs.set('checklist_type', typeFilter);
      const query = qs.toString() ? `?${qs.toString()}` : '';

      const [taskRes, empRes] = await Promise.all([
        apiRequest(`/checklists${query}`),
        isPrivileged ? apiRequest('/employees') : Promise.resolve({ employees: [] }),
      ]);
      setTasks(taskRes.tasks || []);
      setEmployees(empRes.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isPrivileged, empFilter, typeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggle = async (task) => {
    setError('');
    try {
      await apiRequest(`/checklists/${task.id}/toggle`, { method: 'PATCH' });
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/checklists/generate', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(genForm.employee_id),
          checklist_type: genForm.checklist_type,
        }),
      });
      setGenOpen(false);
      setMsg(`Generated standard ${genForm.checklist_type} checklist tasks.`);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/checklists', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(addForm.employee_id),
          checklist_type: addForm.checklist_type,
          task_title: addForm.task_title,
          owner_role: addForm.owner_role,
        }),
      });
      setAddOpen(false);
      setAddForm({ employee_id: '', checklist_type: 'onboarding', task_title: '', owner_role: 'hr' });
      setMsg('Custom checklist task added.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => Boolean(t.is_completed)).length;
  const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && (
        <div className="badge badge-danger" style={{ padding: '10px 14px', borderRadius: 8 }}>
          {error}
        </div>
      )}
      {msg && (
        <div className="badge badge-success" style={{ padding: '10px 14px', borderRadius: 8 }}>
          {msg}
        </div>
      )}

      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Total Checklist Tasks</span>
          </div>
          <div className="kpi-value num">{totalTasks}</div>
          <div className="kpi-meta">Onboarding & exit items</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Completed</span>
          </div>
          <div className="kpi-value num">{completedTasks}</div>
          <div className="kpi-meta">{totalTasks - completedTasks} remaining</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top">
            <span>Completion Progress</span>
          </div>
          <div className="kpi-value num">{pct}%</div>
          <div style={{ height: 6, background: 'var(--border)', borderRadius: 99, marginTop: 4, overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--primary)', transition: 'width 0.2s' }} />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardCheck size={17} color="var(--primary)" /> Onboarding & Exit Checklists
          </h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {isPrivileged && (
              <select className="select" value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employee_code} — {emp.first_name} {emp.last_name}
                  </option>
                ))}
              </select>
            )}
            <select className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">All Types</option>
              <option value="onboarding">Onboarding</option>
              <option value="offboarding">Offboarding / Exit</option>
            </select>
            {isPrivileged && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setGenOpen(true)}>
                  <Sparkles size={15} /> Generate Template
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
                  <Plus size={15} /> Add Task
                </button>
              </>
            )}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 44 }}>Done</th>
                <th>Employee</th>
                <th>Stage</th>
                <th>Checklist Task</th>
                <th>Owner</th>
                <th>Completed By</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    Loading checklists...
                  </td>
                </tr>
              ) : tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No checklist tasks found. {isPrivileged ? 'Use Generate Template to create one.' : ''}
                  </td>
                </tr>
              ) : (
                tasks.map((task) => {
                  const done = Boolean(task.is_completed);
                  return (
                    <tr key={task.id} style={{ opacity: done ? 0.72 : 1 }}>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleToggle(task)}
                          title={done ? 'Mark incomplete' : 'Mark complete'}
                          style={{ padding: 4 }}
                        >
                          {done ? <CheckSquare size={18} color="var(--success)" /> : <Square size={18} color="var(--text-muted)" />}
                        </button>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{task.employee_name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{task.employee_code}</div>
                      </td>
                      <td>
                        <span className={`badge ${task.checklist_type === 'offboarding' ? 'badge-warning' : 'badge-primary'}`} style={{ textTransform: 'capitalize' }}>
                          {task.checklist_type}
                        </span>
                      </td>
                      <td style={{ fontWeight: 500, textDecoration: done ? 'line-through' : 'none' }}>
                        {task.task_title}
                      </td>
                      <td>
                        <span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>
                          {task.owner_role}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {done ? `${task.completed_by_name || 'Done'} (${String(task.completed_at || '').slice(0, 10)})` : 'Pending'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {genOpen && (
        <div className="modal-backdrop" onClick={() => setGenOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Generate Standard Checklist</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGenOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleGenerate}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Employee *</label>
                    <select
                      className="select"
                      required
                      value={genForm.employee_id}
                      onChange={(e) => setGenForm({ ...genForm, employee_id: e.target.value })}
                    >
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Template Type</label>
                    <select
                      className="select"
                      value={genForm.checklist_type}
                      onChange={(e) => setGenForm({ ...genForm, checklist_type: e.target.value })}
                    >
                      <option value="onboarding">Onboarding (4 Tasks)</option>
                      <option value="offboarding">Offboarding / Exit Clearance (4 Tasks)</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setGenOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Generating...' : 'Generate Tasks'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {addOpen && (
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Custom Checklist Task</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddTask}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Employee *</label>
                    <select
                      className="select"
                      required
                      value={addForm.employee_id}
                      onChange={(e) => setAddForm({ ...addForm, employee_id: e.target.value })}
                    >
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.first_name} {emp.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Stage</label>
                    <select
                      className="select"
                      value={addForm.checklist_type}
                      onChange={(e) => setAddForm({ ...addForm, checklist_type: e.target.value })}
                    >
                      <option value="onboarding">Onboarding</option>
                      <option value="offboarding">Offboarding</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Owner Role</label>
                    <select
                      className="select"
                      value={addForm.owner_role}
                      onChange={(e) => setAddForm({ ...addForm, owner_role: e.target.value })}
                    >
                      <option value="hr">HR</option>
                      <option value="it">IT</option>
                      <option value="employee">Employee</option>
                      <option value="finance">Finance</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Task Description *</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g., Issue corporate GitHub & Jira seats"
                      value={addForm.task_title}
                      onChange={(e) => setAddForm({ ...addForm, task_title: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Adding...' : 'Add Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
