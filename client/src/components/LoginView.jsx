import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  LifeBuoy,
  Phone,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.js';
import BrandLogo from './BrandLogo.jsx';

const REMEMBER_EMAIL_KEY = 'nexushr_remembered_email';

function getPasswordStrength(pw) {
  if (!pw) return { level: 0, label: '', color: '#e2e8f0' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 8 && /[A-Z0-9]/.test(pw)) score += 1;
  if (pw.length >= 10 && /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { level: 1, label: 'Weak', color: '#ef4444' };
  if (score === 2) return { level: 2, label: 'Good', color: '#f59e0b' };
  return { level: 3, label: 'Strong', color: '#059669' };
}

export default function LoginView({ branding, onLogin }) {
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [mode, setMode] = useState('signin');
  const [departments, setDepartments] = useState([]);

  // Sign-in state
  const savedEmail = localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
  const [email, setEmail] = useState(savedEmail);
  const [rememberEmail, setRememberEmail] = useState(Boolean(savedEmail));
  const [password, setPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showSetupPw, setShowSetupPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);

  // Setup & Create Account forms
  const [setupForm, setSetupForm] = useState({
    first_name: '',
    last_name: '',
    email: 'admin@payflow.io',
    designation: 'CEO',
    department_id: '',
    base_salary: 6000,
    password: '',
    confirmPassword: '',
  });

  const [registerForm, setRegisterForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    designation: '',
    department_id: '',
    password: '',
    confirmPassword: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [supportModal, setSupportModal] = useState(false);
  const [supportForm, setSupportForm] = useState({
    name: '',
    email: '',
    category: 'account',
    subject: '',
    message: '',
  });
  const [supportNotice, setSupportNotice] = useState('');
  const [supportErr, setSupportErr] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);

  useEffect(() => {
    apiRequest('/auth/setup-status')
      .then((res) => {
        setNeedsSetup(Boolean(res.needsSetup));
        const fixedEmail = res.fixedAdminEmail || 'admin@payflow.io';
        const depts = res.departments || [];
        setDepartments(depts);
        setSetupForm((f) => ({
          ...f,
          email: fixedEmail,
          department_id: depts.length > 0 ? depts[0].id : f.department_id,
        }));
        if (depts.length > 0) {
          setRegisterForm((f) => ({ ...f, department_id: depts[0].id }));
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSetup(false));
  }, []);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (rememberEmail) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim());
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }
      onLogin(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePublicSupport(e) {
    e.preventDefault();
    setSendingSupport(true);
    setSupportErr('');
    setSupportNotice('');
    try {
      const res = await apiRequest('/support/public', {
        method: 'POST',
        body: JSON.stringify(supportForm),
      });
      setSupportNotice(
        `Ticket ${res.ticket.ticket_code} submitted! HR/Admin will reply to ${supportForm.email}.`
      );
      setSupportForm({ name: '', email: '', category: 'account', subject: '', message: '' });
    } catch (err) {
      setSupportErr(err.message);
    } finally {
      setSendingSupport(false);
    }
  }

  async function handleSetupSubmit(e) {
    e.preventDefault();
    setError('');
    if (setupForm.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (setupForm.password !== setupForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest('/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          first_name: setupForm.first_name,
          last_name: setupForm.last_name,
          email: setupForm.email,
          designation: setupForm.designation,
          department_id: setupForm.department_id,
          base_salary: setupForm.base_salary,
          password: setupForm.password,
        }),
      });
      onLogin(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setError('');
    if (registerForm.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (registerForm.password !== registerForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          first_name: registerForm.first_name,
          last_name: registerForm.last_name,
          email: registerForm.email,
          designation: registerForm.designation || 'Employee',
          department_id: registerForm.department_id,
          password: registerForm.password,
        }),
      });
      onLogin(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (checkingSetup) {
    return (
      <div className="login-page">
        <div style={{ color: '#0f766e', fontSize: 14, fontWeight: 500 }}>
          Initializing {branding?.app_name || 'NexusHR'}...
        </div>
      </div>
    );
  }

  const activeStrength = getPasswordStrength(needsSetup ? setupForm.password : registerForm.password);

  return (
    <div className="login-page">
      <button
        type="button"
        onClick={() => {
          setSupportNotice('');
          setSupportErr('');
          setSupportModal(true);
        }}
        style={{
          position: 'absolute',
          top: 20,
          right: 24,
          zIndex: 20,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: '8px 14px',
          borderRadius: 999,
          border: '1px solid #cce3da',
          background: 'rgba(255, 255, 255, 0.92)',
          color: '#0f766e',
          fontWeight: 600,
          fontSize: 13,
          cursor: 'pointer',
          boxShadow: '0 2px 10px rgba(15, 118, 110, 0.08)',
        }}
      >
        <LifeBuoy size={15} />
        <span>Contact & Support</span>
      </button>
      <svg
        className="login-bg-waves"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <filter id="paperShadowUp" x="-10%" y="-20%" width="120%" height="140%">
            <feDropShadow dx="0" dy="-8" stdDeviation="14" floodColor="#0b3934" floodOpacity="0.14" />
          </filter>
          <filter id="paperShadowSoft" x="-10%" y="-20%" width="120%" height="140%">
            <feDropShadow dx="0" dy="-5" stdDeviation="10" floodColor="#0f4c45" floodOpacity="0.11" />
          </filter>
          <linearGradient id="terrace1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#dff1e9" />
            <stop offset="100%" stopColor="#d3ece1" />
          </linearGradient>
          <linearGradient id="terrace2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#bfe2d3" />
            <stop offset="100%" stopColor="#cce8dc" />
          </linearGradient>
          <linearGradient id="terrace3" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#99cfb9" />
            <stop offset="100%" stopColor="#aad9c6" />
          </linearGradient>
          <linearGradient id="terrace4" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6eb59b" />
            <stop offset="100%" stopColor="#82c3aa" />
          </linearGradient>
        </defs>

        {/* Subtle paper-cut sun disc behind terraces */}
        <circle
          cx="1180"
          cy="170"
          r="95"
          fill="#ffffff"
          fillOpacity="0.85"
          filter="url(#paperShadowSoft)"
        />

        {/* Layer 1: Distant pale mint terrace */}
        <path
          d="M0,340 C260,260 520,400 840,320 C1120,250 1290,310 1440,270 L1440,900 L0,900 Z"
          fill="url(#terrace1)"
          filter="url(#paperShadowSoft)"
        />

        {/* Layer 2: Mid eucalyptus terrace */}
        <path
          d="M0,490 C320,560 590,410 910,480 C1170,540 1310,440 1440,465 L1440,900 L0,900 Z"
          fill="url(#terrace2)"
          filter="url(#paperShadowUp)"
        />

        {/* Layer 3: Lower sage terrace */}
        <path
          d="M0,655 C280,585 620,715 960,635 C1200,580 1340,630 1440,610 L1440,900 L0,900 Z"
          fill="url(#terrace3)"
          filter="url(#paperShadowUp)"
        />

        {/* Layer 4: Foreground deep-sage paper terrace */}
        <path
          d="M0,785 C340,840 680,720 1040,785 C1240,820 1360,765 1440,775 L1440,900 L0,900 Z"
          fill="url(#terrace4)"
          filter="url(#paperShadowUp)"
        />
      </svg>
      <div className="login-container">
        <div className="login-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
              <BrandLogo branding={branding} size={44} />
              <div>
                <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.01em' }}>
                  {branding?.app_name || 'NexusHR'}
                </div>
                <div style={{ fontSize: 12, color: '#a7f3d0' }}>
                  {branding?.tagline || 'Workforce, Payroll & Leave Suite'}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'inline-block',
                fontSize: 11.5,
                fontWeight: 600,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: '#6ee7b7',
                background: 'rgba(16, 185, 129, 0.16)',
                padding: '4px 10px',
                borderRadius: 999,
                marginBottom: 14,
              }}
            >
              People-First HR & Payroll
            </div>

            <h1 style={{ fontSize: 27, lineHeight: 1.25, margin: '0 0 12px', fontWeight: 700 }}>
              Built for teams who value clarity, fairness & speed.
            </h1>
            <p style={{ color: '#d1fae5', fontSize: 13.8, margin: 0, lineHeight: 1.6 }}>
              Track daily attendance, approve leaves smoothly, and disburse accurate monthly
              payroll from one warm, unified portal.
            </p>

            <div className="login-feature-list">
              <div className="login-feature-item">
                <Clock size={16} color="#6ee7b7" />
                <span>One-click daily Clock-In, WFH & overtime tracking</span>
              </div>
              <div className="login-feature-item">
                <CheckCircle2 size={16} color="#6ee7b7" />
                <span>Real-time leave balances & instant manager approvals</span>
              </div>
              <div className="login-feature-item">
                <FileSpreadsheet size={16} color="#6ee7b7" />
                <span>Automated payroll runs & printable monthly payslips</span>
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: 28,
              paddingTop: 14,
              borderTop: '1px solid rgba(255,255,255,0.14)',
              fontSize: 12,
              color: '#a7f3d0',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0 }} />
            <span>Role-based access control · Encrypted credentials · SQLite persistence</span>
          </div>
        </div>

        <div className="login-form-pane">
          {needsSetup && (
            <div className="login-tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError('');
                }}
                className={`login-tab-btn ${mode !== 'signin' && mode !== 'register' ? 'active' : ''}`}
              >
                <ShieldCheck size={14} />
                Admin Setup
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className={`login-tab-btn ${mode === 'signin' ? 'active' : ''}`}
              >
                <LogIn size={14} />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`login-tab-btn ${mode === 'register' ? 'active' : ''}`}
              >
                <UserPlus size={14} />
                Create Account
              </button>
            </div>
          )}

          {needsSetup && mode !== 'signin' && mode !== 'register' ? (
            <>
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#0f172a' }}>
                Welcome! Set up your workspace
              </h2>
              <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                Create the primary Administrator account for your organization.
              </p>

              {error && <div className="alert alert-error">{error}</div>}

              <form onSubmit={handleSetupSubmit} className="form-grid">
                <div className="form-field">
                  <label className="form-label">First Name</label>
                  <input
                    className="input"
                    required
                    value={setupForm.first_name}
                    onChange={(e) => setSetupForm({ ...setupForm, first_name: e.target.value })}
                    placeholder="First name"
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Last Name</label>
                  <input
                    className="input"
                    required
                    value={setupForm.last_name}
                    onChange={(e) => setSetupForm({ ...setupForm, last_name: e.target.value })}
                    placeholder="Last name"
                  />
                </div>
                <div className="form-field full">
                  <label className="form-label">Fixed Admin Email (Locked)</label>
                  <input
                    className="input"
                    type="email"
                    disabled
                    value={setupForm.email}
                    style={{ background: '#f4f7f5', color: '#334155', fontWeight: 600 }}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Department</label>
                  <select
                    className="select"
                    value={setupForm.department_id}
                    onChange={(e) => setSetupForm({ ...setupForm, department_id: e.target.value })}
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Designation</label>
                  <input
                    className="input"
                    required
                    value={setupForm.designation}
                    onChange={(e) => setSetupForm({ ...setupForm, designation: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Password (min 8 chars)</label>
                  <div className="password-wrap">
                    <input
                      className="input"
                      style={{ paddingRight: 34 }}
                      type={showSetupPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={setupForm.password}
                      onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowSetupPw((v) => !v)}
                      title={showSetupPw ? 'Hide password' : 'Show password'}
                    >
                      {showSetupPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label">Confirm Password</label>
                  <input
                    className="input"
                    type={showSetupPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={setupForm.confirmPassword}
                    onChange={(e) => setSetupForm({ ...setupForm, confirmPassword: e.target.value })}
                  />
                </div>
                {setupForm.password && (
                  <div className="form-field full">
                    <div className="strength-bar">
                      {[1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="strength-seg"
                          style={{ background: activeStrength.level >= idx ? activeStrength.color : '#e2e8f0' }}
                        />
                      ))}
                    </div>
                    <div style={{ fontSize: 11.5, color: activeStrength.color, fontWeight: 600 }}>
                      Password strength: {activeStrength.label}
                    </div>
                  </div>
                )}
                <div className="form-field full" style={{ marginTop: 4 }}>
                  <button className="login-btn-primary" type="submit" disabled={loading}>
                    <UserPlus size={16} />
                    {loading ? 'Creating Workspace...' : 'Create Admin & Enter Workspace'}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              {!needsSetup && (
                <div className="login-tabs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError('');
                    }}
                    className={`login-tab-btn ${mode === 'signin' ? 'active' : ''}`}
                  >
                    <LogIn size={14} />
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className={`login-tab-btn ${mode === 'register' ? 'active' : ''}`}
                  >
                    <UserPlus size={14} />
                    Create Account
                  </button>
                </div>
              )}

              {mode === 'signin' ? (
                <>
                  <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#0f172a' }}>
                    Welcome back
                  </h2>
                  <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                    Sign in with your work email to check attendance, leave, and payslips.
                  </p>

                  {error && <div className="alert alert-error">{error}</div>}

                  <form
                    onSubmit={handleLoginSubmit}
                    style={{ display: 'flex', flexDirection: 'column', gap: 15 }}
                  >
                    <div className="form-field">
                      <label className="form-label">Work Email</label>
                      <div style={{ position: 'relative' }}>
                        <Mail
                          size={15}
                          style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                        />
                        <input
                          className="input"
                          style={{ paddingLeft: 34 }}
                          type="email"
                          placeholder="name@company.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-field">
                      <label className="form-label">Password</label>
                      <div className="password-wrap">
                        <Lock
                          size={15}
                          style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                        />
                        <input
                          className="input"
                          style={{ paddingLeft: 34, paddingRight: 36 }}
                          type={showLoginPw ? 'text' : 'password'}
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          className="password-toggle"
                          onClick={() => setShowLoginPw((v) => !v)}
                          title={showLoginPw ? 'Hide password' : 'Show password'}
                        >
                          {showLoginPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={rememberEmail}
                        onChange={(e) => setRememberEmail(e.target.checked)}
                      />
                      Remember my work email
                    </label>

                    <button className="login-btn-primary" type="submit" disabled={loading}>
                      {loading ? 'Signing in...' : 'Sign In'}
                      <ArrowRight size={16} />
                    </button>
                  </form>

                  <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                    New to the team?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0f766e',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Create an account
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 700, color: '#0f172a' }}>
                    Join your team workspace
                  </h2>
                  <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                    Create your employee account to manage attendance, leave, and payslips.
                  </p>

                  {error && <div className="alert alert-error">{error}</div>}

                  <form onSubmit={handleRegisterSubmit} className="form-grid">
                    <div className="form-field">
                      <label className="form-label">First Name</label>
                      <input
                        className="input"
                        required
                        placeholder="First name"
                        value={registerForm.first_name}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, first_name: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Last Name</label>
                      <input
                        className="input"
                        required
                        placeholder="Last name"
                        value={registerForm.last_name}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, last_name: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-field full">
                      <label className="form-label">Work Email</label>
                      <input
                        className="input"
                        type="email"
                        required
                        placeholder="name@company.com"
                        value={registerForm.email}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, email: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Department</label>
                      <select
                        className="select"
                        value={registerForm.department_id}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, department_id: e.target.value })
                        }
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label className="form-label">Designation</label>
                      <input
                        className="input"
                        placeholder="e.g., Software Engineer"
                        value={registerForm.designation}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, designation: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Password (min 6 chars)</label>
                      <div className="password-wrap">
                        <input
                          className="input"
                          style={{ paddingRight: 34 }}
                          type={showRegPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={registerForm.password}
                          onChange={(e) =>
                            setRegisterForm({ ...registerForm, password: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="password-toggle"
                          onClick={() => setShowRegPw((v) => !v)}
                          title={showRegPw ? 'Hide password' : 'Show password'}
                        >
                          {showRegPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label className="form-label">Confirm Password</label>
                      <input
                        className="input"
                        type={showRegPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={registerForm.confirmPassword}
                        onChange={(e) =>
                          setRegisterForm({ ...registerForm, confirmPassword: e.target.value })
                        }
                      />
                    </div>
                    {registerForm.password && (
                      <div className="form-field full">
                        <div className="strength-bar">
                          {[1, 2, 3].map((idx) => (
                            <div
                              key={idx}
                              className="strength-seg"
                              style={{ background: activeStrength.level >= idx ? activeStrength.color : '#e2e8f0' }}
                            />
                          ))}
                        </div>
                        <div style={{ fontSize: 11.5, color: activeStrength.color, fontWeight: 600 }}>
                          Password strength: {activeStrength.label}
                        </div>
                      </div>
                    )}
                    <div className="form-field full" style={{ marginTop: 4 }}>
                      <button className="login-btn-primary" type="submit" disabled={loading}>
                        <UserPlus size={16} />
                        {loading ? 'Creating Account...' : 'Create Account'}
                      </button>
                    </div>
                  </form>

                  <div style={{ marginTop: 14, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0f766e',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Sign In
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {supportModal && (
        <div className="modal-backdrop" onClick={() => setSupportModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Contact {branding?.app_name || 'NexusHR'} Support</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSupportModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handlePublicSupport}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    fontSize: 12.5,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 14,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Mail size={13} color="var(--primary)" /> {branding?.support_email || 'support@nexushr.io'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Phone size={13} color="var(--primary)" /> {branding?.support_phone || '+1-800-555-0199'}
                  </span>
                </div>

                {supportErr && <div className="alert alert-error" style={{ marginBottom: 0 }}>{supportErr}</div>}
                {supportNotice && <div className="alert alert-success" style={{ marginBottom: 0 }}>{supportNotice}</div>}

                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Your Name</label>
                    <input
                      className="input"
                      required
                      value={supportForm.name}
                      onChange={(e) => setSupportForm({ ...supportForm, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Work Email</label>
                    <input
                      className="input"
                      type="email"
                      required
                      value={supportForm.email}
                      onChange={(e) => setSupportForm({ ...supportForm, email: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Topic</label>
                    <select
                      className="select"
                      value={supportForm.category}
                      onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                    >
                      <option value="account">Login / Password Help</option>
                      <option value="payroll">Payroll Inquiry</option>
                      <option value="technical">Technical Issue</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Subject</label>
                    <input
                      className="input"
                      required
                      value={supportForm.subject}
                      onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Message</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      required
                      placeholder="Describe how our team can help..."
                      value={supportForm.message}
                      onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSupportModal(false)}>
                  Close
                </button>
                <button type="submit" className="btn btn-primary" disabled={sendingSupport}>
                  {sendingSupport ? 'Sending...' : 'Submit Support Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
