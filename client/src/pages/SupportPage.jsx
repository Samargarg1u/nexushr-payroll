import React, { useEffect, useState } from 'react';
import { Plus, MessageSquare, Send, Mail, Phone, X } from 'lucide-react';
import { apiRequest } from '../api.js';

export default function SupportPage({ user, branding }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [newModal, setNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    category: 'payroll',
    priority: 'medium',
    subject: '',
    message: '',
  });

  const [activeThread, setActiveThread] = useState(null); // { ticket, replies }
  const [replyMsg, setReplyMsg] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  async function loadTickets() {
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      const res = await apiRequest(`/support/tickets?${params.toString()}`);
      setTickets(res.tickets || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [statusFilter, categoryFilter]);

  async function handleCreateTicket(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const res = await apiRequest('/support/tickets', {
        method: 'POST',
        body: JSON.stringify(newForm),
      });
      setNewModal(false);
      setNewForm({ category: 'payroll', priority: 'medium', subject: '', message: '' });
      setSuccess(`Support ticket ${res.ticket.ticket_code} created.`);
      loadTickets();
    } catch (err) {
      setError(err.message);
    }
  }

  async function openTicketThread(id) {
    setError('');
    try {
      const res = await apiRequest(`/support/tickets/${id}`);
      setActiveThread({ ticket: res.ticket, replies: res.replies || [] });
      setReplyMsg('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSendReply(e) {
    e.preventDefault();
    if (!activeThread || !replyMsg.trim()) return;
    setSendingReply(true);
    setError('');
    try {
      const res = await apiRequest(`/support/tickets/${activeThread.ticket.id}/replies`, {
        method: 'POST',
        body: JSON.stringify({ message: replyMsg }),
      });
      setActiveThread((prev) => ({
        ticket: res.ticket,
        replies: [...prev.replies, res.reply],
      }));
      setReplyMsg('');
      loadTickets();
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingReply(false);
    }
  }

  async function handleStatusChange(ticketId, status) {
    setError('');
    try {
      const res = await apiRequest(`/support/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setActiveThread((prev) => (prev ? { ...prev, ticket: res.ticket } : null));
      setSuccess(`Ticket ${res.ticket.ticket_code} marked ${status.replace('_', ' ')}.`);
      loadTickets();
    } catch (err) {
      setError(err.message);
    }
  }

  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length;

  const statusBadge = (s) => {
    if (s === 'open') return 'badge-warning';
    if (s === 'in_progress') return 'badge-info';
    if (s === 'resolved') return 'badge-success';
    return 'badge-neutral';
  };

  const priorityBadge = (p) => {
    if (p === 'urgent' || p === 'high') return 'badge-danger';
    if (p === 'medium') return 'badge-warning';
    return 'badge-neutral';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {/* Direct Support Contact Strip */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <div>
          <h3 className="card-title" style={{ marginBottom: 4 }}>
            {branding?.app_name || 'NexusHR'} Helpdesk & Direct Contact
          </h3>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Mail size={14} color="var(--primary)" />
              {branding?.support_email || 'support@nexushr.io'}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Phone size={14} color="var(--primary)" />
              {branding?.support_phone || '+1-800-555-0199'}
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setNewModal(true)}>
          <Plus size={15} /> New Support Ticket
        </button>
      </div>

      {/* Ticket Summary KPIs */}
      <div className="grid grid-3">
        <div className="card kpi-card">
          <div className="kpi-top"><span>Open Tickets</span></div>
          <div className="kpi-value num" style={{ color: 'var(--warning)' }}>{openCount}</div>
          <div className="kpi-meta">Awaiting initial HR/Admin response</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>In Progress</span></div>
          <div className="kpi-value num" style={{ color: 'var(--info)' }}>{inProgCount}</div>
          <div className="kpi-meta">Active conversations</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-top"><span>Resolved / Closed</span></div>
          <div className="kpi-value num" style={{ color: 'var(--success)' }}>{resolvedCount}</div>
          <div className="kpi-meta">Completed support requests</div>
        </div>
      </div>

      {/* Tickets Table */}
      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <h3 className="card-title" style={{ marginRight: 6 }}>
              {isPrivileged ? 'All Support Tickets' : 'My Support Tickets'}
            </h3>
            <select
              className="select"
              style={{ width: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <select
              className="select"
              style={{ width: 160 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              <option value="payroll">Payroll</option>
              <option value="leave">Leave</option>
              <option value="attendance">Attendance</option>
              <option value="account">Account / Login</option>
              <option value="technical">Technical</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ticket</th>
                {isPrivileged && <th>Requester</th>}
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Updated</th>
                <th className="text-right">Thread</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 7 : 6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No support tickets found.
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>
                        <span className="num" style={{ color: 'var(--primary)', marginRight: 6 }}>
                          {t.ticket_code}
                        </span>
                        {t.subject}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {t.message.slice(0, 72)}{t.message.length > 72 ? '...' : ''}
                      </div>
                    </td>
                    {isPrivileged && (
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.requester_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t.requester_email}</div>
                      </td>
                    )}
                    <td><span className="badge badge-neutral">{t.category}</span></td>
                    <td><span className={`badge ${priorityBadge(t.priority)}`}>{t.priority}</span></td>
                    <td><span className={`badge ${statusBadge(t.status)}`}>{t.status.replace('_', ' ')}</span></td>
                    <td className="num" style={{ fontSize: 12.5 }}>{t.updated_at}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openTicketThread(t.id)}
                      >
                        <MessageSquare size={13} /> Open ({t.reply_count || 0})
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Ticket Modal */}
      {newModal && (
        <div className="modal-backdrop" onClick={() => setNewModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Create Support Ticket</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateTicket}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Category</label>
                    <select
                      className="select"
                      value={newForm.category}
                      onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                    >
                      <option value="payroll">Payroll & Payslip</option>
                      <option value="leave">Leave & Balance</option>
                      <option value="attendance">Attendance & Overtime</option>
                      <option value="account">Account & Access</option>
                      <option value="technical">Technical Issue</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Priority</label>
                    <select
                      className="select"
                      value={newForm.priority}
                      onChange={(e) => setNewForm({ ...newForm, priority: e.target.value })}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Subject</label>
                    <input
                      className="input"
                      required
                      placeholder="Brief summary of your issue or question"
                      value={newForm.subject}
                      onChange={(e) => setNewForm({ ...newForm, subject: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Details</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      required
                      placeholder="Describe the details so HR / Admin can help quickly..."
                      value={newForm.message}
                      onChange={(e) => setNewForm({ ...newForm, message: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setNewModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket Thread Modal */}
      {activeThread && (
        <div className="modal-backdrop" onClick={() => setActiveThread(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">
                  {activeThread.ticket.ticket_code} — {activeThread.ticket.subject}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {activeThread.ticket.requester_name} ({activeThread.ticket.requester_email}) ·{' '}
                  {activeThread.ticket.category} · Priority: {activeThread.ticket.priority}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {isPrivileged ? (
                  <select
                    className="select"
                    style={{ width: 140, padding: '5px 8px', fontSize: 12.5 }}
                    value={activeThread.ticket.status}
                    onChange={(e) => handleStatusChange(activeThread.ticket.id, e.target.value)}
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                ) : (
                  activeThread.ticket.status !== 'closed' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleStatusChange(activeThread.ticket.id, 'closed')}
                    >
                      Close Ticket
                    </button>
                  )
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveThread(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  {activeThread.ticket.requester_name} · Initial Request ({activeThread.ticket.created_at})
                </div>
                <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{activeThread.ticket.message}</div>
              </div>

              {activeThread.replies.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background:
                      r.author_role === 'admin' || r.author_role === 'hr'
                        ? 'var(--primary-soft)'
                        : 'var(--bg-surface)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <strong>
                      {r.author_name}{' '}
                      <span className="badge badge-neutral" style={{ marginLeft: 4 }}>
                        {r.author_role}
                      </span>
                    </strong>
                    <span className="num" style={{ color: 'var(--text-muted)' }}>{r.created_at}</span>
                  </div>
                  <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{r.message}</div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendReply}>
              <div className="modal-footer" style={{ justifyContent: 'space-between', gap: 10 }}>
                <input
                  className="input"
                  placeholder="Write a reply..."
                  value={replyMsg}
                  onChange={(e) => setReplyMsg(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={sendingReply}>
                  <Send size={14} /> {sendingReply ? 'Sending...' : 'Reply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
