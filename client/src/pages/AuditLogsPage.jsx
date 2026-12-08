import React, { useEffect, useState } from 'react';
import { Search, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api.js';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadLogs() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '150' });
      if (search) params.set('search', search);
      if (entityType) params.set('entity_type', entityType);
      const res = await apiRequest(`/settings/audit-logs?${params.toString()}`);
      setLogs(res.logs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [entityType]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1 }}>
            <div style={{ position: 'relative', minWidth: 240, flex: '1 1 240px', maxWidth: 340 }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Search action, actor, details..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
              />
            </div>
            <select
              className="select"
              style={{ width: 180 }}
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
            >
              <option value="">All Entities</option>
              <option value="employee">Employee</option>
              <option value="leave_request">Leave Request</option>
              <option value="attendance">Attendance</option>
              <option value="payroll_run">Payroll Run</option>
              <option value="payroll_item">Payroll Item</option>
              <option value="reimbursement">Reimbursement</option>
              <option value="company_settings">Company Settings</option>
            </select>
            <button type="button" className="btn btn-secondary" onClick={loadLogs}>
              Search
            </button>
          </div>
          <button type="button" className="btn btn-secondary" onClick={loadLogs}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Timestamp (UTC)</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{log.created_at}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{log.actor_name || 'System'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {log.actor_code || ''} {log.actor_role ? `· ${log.actor_role}` : ''}
                      </div>
                    </td>
                    <td><span className="badge badge-primary">{log.action}</span></td>
                    <td>
                      <span className="badge badge-neutral">
                        {log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ''}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 340, wordBreak: 'break-word' }}>
                      {log.details || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
