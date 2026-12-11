import React, { useState } from 'react';
import { api } from './api.js';
import { Dialog } from './Leaves.jsx';

export default function ChangePassword({ onClose, onDone }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const field = (key, label, autoComplete) => <label>{label}<input type="password" required minLength={key === 'current' ? 1 : 8} maxLength={72} autoComplete={autoComplete} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>;
  const save = async event => {
    event.preventDefault();
    if (busy) return;
    if (form.next.length < 8) return setError('New password must be at least 8 characters.');
    if (form.next !== form.confirm) return setError('New passwords do not match.');
    setBusy(true); setError('');
    try { await api.changePassword(form.current, form.next); onDone(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <Dialog title="Change password" busy={busy} onClose={() => { if (!busy) onClose(); }}><form className="lv-form" onSubmit={save}>
    {field('current', 'Current password', 'current-password')}
    {field('next', 'New password', 'new-password')}
    {field('confirm', 'Confirm new password', 'new-password')}
    <p className="lv-hint">At least 8 characters.</p>
    {error && <p className="lv-error" role="alert">{error}</p>}
    <footer><button type="button" className="lv-button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="lv-button primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></footer>
  </form></Dialog>;
}
