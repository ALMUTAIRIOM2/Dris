import React, { useState } from 'react';
import { Dialog } from './Leaves.jsx';
import { api } from './api.js';
import { DEPARTMENTS } from './departments.js';

export default function AddUser({ current, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', username: '', password: '', role: 'Technologist', department: DEPARTMENTS[0], badge: '', email: '', shift: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const roles = current.role === 'Operations' ? ['Technologist', 'Supervisor', 'Manager', 'Operations'] : ['Technologist', 'Supervisor', 'Manager'];
  const field = (key, label, props = {}) => <label>{label}<input {...props} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}/></label>;
  const save = async event => {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { const result = await api.createUser(form); onCreated(result.user); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <Dialog title="Add user" busy={busy} onClose={() => { if (!busy) onClose(); }}><form className="lv-form" onSubmit={save}>
    {field('name', 'Full name', { required: true, maxLength: 120, autoComplete: 'off' })}
    <div className="lv-form-row">{field('username', 'Username', { required: true, minLength: 3, maxLength: 64, pattern: '[A-Za-z0-9._\\-]+', autoComplete: 'off', autoCapitalize: 'none', spellCheck: false })}
      <label>Role<select value={form.role} onChange={event => setForm({ ...form, role: event.target.value })}>{roles.map(role => <option key={role}>{role}</option>)}</select></label></div>
    <label>Department<select required value={form.department} onChange={event => setForm({ ...form, department: event.target.value })}>{DEPARTMENTS.map(d => <option key={d}>{d}</option>)}</select></label>
    <div className="lv-form-row">{field('badge', 'Badge (optional)', { maxLength: 64 })}{field('shift', 'Shift (optional)', { maxLength: 80 })}</div>
    {field('email', 'Email (optional)', { type: 'email', maxLength: 254 })}
    {field('password', 'Password', { type: 'password', required: true, minLength: 12, maxLength: 72, autoComplete: 'new-password' })}
    <p className="lv-hint">At least 12 characters. Share the username and password with the employee securely.</p>
    {error && <p className="lv-error" role="alert">{error}</p>}
    <footer><button type="button" className="lv-button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="lv-button primary" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</button></footer>
  </form></Dialog>;
}
