import React, { useEffect, useState } from 'react';
import { Upload, Check, X, Trash2, Download } from 'lucide-react';
import { apiRequest } from '../api.js';

export default function DocumentsPage({ user }) {
  const isPrivileged = user.role === 'admin' || user.role === 'hr';
  const [documents, setDocuments] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    doc_type: 'id_proof',
    title: '',
    file_name: '',
    file_data_url: '',
  });

  async function loadDocs() {
    setError('');
    try {
      const q = statusFilter ? `?status=${statusFilter}` : '';
      const res = await apiRequest(`/documents${q}`);
      setDocuments(res.documents || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadDocs();
  }, [statusFilter]);

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setError('File size must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((f) => ({
        ...f,
        file_name: file.name,
        title: f.title || file.name.replace(/\.[^.]+$/, ''),
        file_data_url: String(reader.result),
      }));
    };
    reader.readAsDataURL(file);
  }

  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.file_data_url) {
      setError('Please select a file to upload.');
      return;
    }
    try {
      await apiRequest('/documents', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setModalOpen(false);
      setForm({ doc_type: 'id_proof', title: '', file_name: '', file_data_url: '' });
      setSuccess('Document uploaded for HR verification.');
      loadDocs();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleVerify(id, decision) {
    setError('');
    try {
      await apiRequest(`/documents/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Document marked ${decision}.`);
      loadDocs();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    setError('');
    try {
      await apiRequest(`/documents/${id}`, { method: 'DELETE' });
      setSuccess('Document deleted.');
      loadDocs();
    } catch (err) {
      setError(err.message);
    }
  }

  const badgeClass = (s) =>
    s === 'verified' ? 'badge-success' : s === 'pending' ? 'badge-warning' : 'badge-danger';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <h3 className="card-title">
              {isPrivileged ? 'Employee Document Vault' : 'My Documents'}
            </h3>
            <select
              className="select"
              style={{ width: 150 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Upload size={15} /> Upload Document
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {isPrivileged && <th>Employee</th>}
                <th>Type</th>
                <th>Title & File</th>
                <th>Status</th>
                <th>Uploaded</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 6 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No documents uploaded yet.
                  </td>
                </tr>
              ) : (
                documents.map((d) => (
                  <tr key={d.id}>
                    {isPrivileged && (
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.employee_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.department_name}</div>
                      </td>
                    )}
                    <td><span className="badge badge-neutral">{d.doc_type.replace('_', ' ')}</span></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.file_name}</div>
                    </td>
                    <td><span className={`badge ${badgeClass(d.status)}`}>{d.status}</span></td>
                    <td className="num" style={{ fontSize: 12.5 }}>{d.created_at}</td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <a
                          href={d.file_data_url}
                          download={d.file_name}
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none' }}
                          title="Download"
                        >
                          <Download size={13} />
                        </a>
                        {isPrivileged && d.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleVerify(d.id, 'verified')}
                              title="Verify"
                            >
                              <Check size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleVerify(d.id, 'rejected')}
                              title="Reject"
                            >
                              <X size={13} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => handleDelete(d.id)}
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Upload Document</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleUpload}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label">Document Type</label>
                  <select
                    className="select"
                    value={form.doc_type}
                    onChange={(e) => setForm({ ...form, doc_type: e.target.value })}
                  >
                    <option value="id_proof">Government ID / Aadhaar / Passport</option>
                    <option value="pan_tax">PAN / Tax ID Card</option>
                    <option value="offer_letter">Offer / Appointment Letter</option>
                    <option value="bank_proof">Bank Account / Cancelled Cheque</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Document Title</label>
                  <input
                    className="input"
                    required
                    placeholder="e.g., PAN Card 2026"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Select File (PDF, PNG, JPG — max 1 MB)</label>
                  <input
                    className="input"
                    type="file"
                    accept="image/*,.pdf"
                    required
                    onChange={handleFileChange}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">Upload</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
