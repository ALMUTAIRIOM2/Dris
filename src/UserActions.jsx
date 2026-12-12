import React, { useState } from 'react';
import { api } from './api.js';
import { Dialog } from './Leaves.jsx';
import { DEPARTMENTS } from './departments.js';

const ROLES = ['Technologist', 'Supervisor', 'Manager', 'Operations'];

export default function UserActions({ target, current, onClose, onUpdated }) {
  const self = current?.id === target.id;
  const [form, setForm] = useState({ name: target.name, badge: target.badge || '', shift: target.shift || '', department: target.department || '', role: target.role, assetAccess: target.asset_access === true });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [confirm, setConfirm] = useState(null);
  const run = async (payload, message) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice(''); setConfirm(null);
    try { const result = await api.updateUser({ id: target.id, ...payload }); if (result.user) onUpdated(result.user); setNotice(message); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const field = (key, label, max) => <label>{label}<input value={form[key]} maxLength={max} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>;
  const active = target.status === 'Active';
  return <Dialog title={`Manage ${target.name}`} busy={busy} onClose={() => { if (!busy) onClose(); }}>
    <form className="lv-form" onSubmit={e => { e.preventDefault(); run({ ...form, role: self ? undefined : form.role }, 'Details saved.'); }}>
      <p className="lv-hint">Username: <strong>{target.username}</strong></p>
      {field('name', 'Full name', 120)}
      <div className="lv-form-row">{field('badge', 'Badge number', 64)}{field('shift', 'Shift', 80)}</div>
      <label>Department<select value={form.department} onChange={e => setForm({ ...form, department: e.target.value })}>{[...(DEPARTMENTS.includes(form.department) ? [] : [form.department]), ...DEPARTMENTS].map(d => <option key={d} value={d}>{d || '—'}</option>)}</select></label>
      <label>Role<select value={form.role} disabled={self} onChange={e => setForm({ ...form, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
      <label className="lv-check"><input type="checkbox" checked={form.assetAccess} onChange={e => setForm({ ...form, assetAccess: e.target.checked })}/><span>Unlock rooms, portables, daily inspection and maintenance<small style={{ display: 'block', fontWeight: 400, opacity: .7 }}>When unticked these pages show a lock for this person.</small></span></label>
      {self && <p className="lv-hint">You cannot change your own role or status.</p>}
      <footer><button type="button" className="lv-button" disabled={busy} onClick={onClose}>Close</button><button type="submit" className="lv-button primary" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button></footer>
      <hr style={{ border: 0, borderTop: '1px solid #E2E8F0', margin: '4px 0' }}/>
      {confirm === 'reset' ? <div className="lv-actions"><span className="lv-hint">Reset password to the default (dris2026)?</span><button type="button" className="lv-button danger" disabled={busy} onClick={() => run({ resetPassword: true }, 'Password reset to dris2026.')}>Confirm reset</button><button type="button" className="lv-button" onClick={() => setConfirm(null)}>Cancel</button></div>
        : <button type="button" className="lv-button" disabled={busy} onClick={() => setConfirm('reset')}>Reset password to default</button>}
      {!self && (confirm === 'status' ? <div className="lv-actions"><span className="lv-hint">{active ? 'Deactivate this account? They will not be able to sign in.' : 'Activate this account?'}</span><button type="button" className={`lv-button ${active ? 'danger' : 'primary'}`} disabled={busy} onClick={() => run({ status: active ? 'Inactive' : 'Active' }, active ? 'Account deactivated.' : 'Account activated.')}>Confirm</button><button type="button" className="lv-button" onClick={() => setConfirm(null)}>Cancel</button></div>
        : <button type="button" className={`lv-button ${active ? 'danger' : ''}`} disabled={busy} onClick={() => setConfirm('status')}>{active ? 'Deactivate account' : 'Activate account'}</button>)}
      {notice && <p className="lv-notice" role="status">{notice}</p>}
      {error && <p className="lv-error" role="alert">{error}</p>}
    </form>
  </Dialog>;
}
