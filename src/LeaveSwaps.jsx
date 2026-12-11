import React, { useEffect, useState } from 'react';
import { Repeat, Check } from 'lucide-react';
import { api } from './api.js';
import { isReviewer } from '../shared/leave.js';
import { Dialog, SlotBadge } from './Leaves.jsx';

const label = value => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// Dates of the first (1) or second (2) two weeks of a 28-day Long Vacation slot.
export const halfDates = (start, half) => `${label(addDays(start, (half - 1) * 14))} – ${label(addDays(start, (half - 1) * 14 + 13))}`;
export const halfName = half => (half === 1 ? 'First 2 weeks' : 'Second 2 weeks');
const STATUS_CLASS = { 'Pending Partner': 'pending', 'Pending Supervisor': 'pending', Approved: 'approved' };

function HalfPicker({ legend, start, value, onChange }) {
  return <fieldset className="lv-slots"><legend>{legend}</legend><div role="radiogroup" className="lv-slot-list">{[1, 2].map(h =>
    <button type="button" role="radio" aria-checked={value === h} key={h} className={`lv-slot ${value === h ? 'selected' : ''}`} onClick={() => onChange(h)}>
      <span className="lv-slot-dates"><strong>{halfName(h)}</strong> <mark className="lv-slot-mark">{halfDates(start, h)}</mark></span></button>)}</div></fieldset>;
}

export default function LeaveSwaps({ user, swapFor, onCloseSwap, onChanged, version }) {
  const [swaps, setSwaps] = useState([]), [partners, setPartners] = useState(null);
  const [form, setForm] = useState({ partner: '', give: 0, take: 0 }), [act, setAct] = useState(null), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const reload = () => api.leaveSwaps().then(r => setSwaps(r.swaps)).catch(() => {});
  useEffect(() => { reload(); }, [version]);
  useEffect(() => {
    if (!swapFor) return;
    setForm({ partner: '', give: 0, take: 0 }); setError(''); setPartners(null);
    api.swapPartners().then(r => setPartners(r.partners)).catch(err => { setPartners([]); setError(err.message); });
  }, [swapFor]);
  const partner = partners?.find(p => p.id === form.partner);
  const run = async (fn, done) => {
    if (busy) return; setBusy(true); setError('');
    try { await fn(); done(); await reload(); onChanged(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const submit = event => { event.preventDefault();
    if (!partner || !form.give || !form.take) { setError('Choose a colleague and both two-week periods.'); return; }
    run(() => api.requestSwap({ myRequestId: swapFor.id, partnerRequestId: partner.id, giveHalf: form.give, takeHalf: form.take }), onCloseSwap);
  };
  const decide = event => { event.preventDefault(); if (act.action === 'reject' && !note.trim()) { setError('Add a reason for rejection.'); return; } run(() => api.updateSwap(act.swap.id, act.action, note), () => setAct(null)); };
  const actions = s => {
    const b = (action, text, cls = '') => <button key={action} className={`lv-button ${cls}`} onClick={() => { setAct({ swap: s, action }); setNote(''); setError(''); }}>{text}</button>;
    if (s.status === 'Pending Partner' && s.partner_id === user.id) return [b('accept', 'Accept', 'primary'), b('decline', 'Decline', 'danger')];
    if (s.status === 'Pending Supervisor' && isReviewer(user) && ![s.requester_id, s.partner_id].includes(user.id)) return [b('approve', <><Check size={14}/> Approve</>), b('reject', 'Reject', 'danger')];
    if (s.status.startsWith('Pending') && s.requester_id === user.id) return [b('cancel', 'Cancel')];
    return null;
  };
  const describe = s => <>
    <p><strong>{s.requester_name}</strong> gives <SlotBadge type="Long Vacation" n={s.requester_slot}/> {halfName(s.give_half)} <mark className="lv-slot-mark">{halfDates(s.requester_start, s.give_half)}</mark></p>
    <p><strong>{s.partner_name}</strong> gives <SlotBadge type="Long Vacation" n={s.partner_slot}/> {halfName(s.take_half)} <mark className="lv-slot-mark">{halfDates(s.partner_start, s.take_half)}</mark></p></>;
  const title = { accept: 'Accept swap', decline: 'Decline swap', cancel: 'Cancel swap', approve: 'Approve swap', reject: 'Reject swap' };
  return <>
    {swaps.length > 0 && <div className="lv-card lv-swaps"><h2><Repeat size={16}/> Long Vacation swaps</h2>{swaps.map(s =>
      <div className="lv-swap" key={s.id}><div>{describe(s)}{s.review_note && <p className="lv-note">{s.review_note}</p>}</div>
        <div className="lv-actions"><span className={`lv-badge ${STATUS_CLASS[s.status] || 'rejected'}`}>{s.status}</span>{actions(s)}</div></div>)}</div>}
    {swapFor && <Dialog title="Swap 2 weeks" busy={busy} onClose={() => { if (!busy) onCloseSwap(); }}>
      <form onSubmit={submit} className="lv-form">
        <p className="lv-hint">Exchange two weeks of your Long Vacation with a colleague's two weeks. Your colleague must accept, then the supervisor approves.</p>
        <HalfPicker legend={`You give (your slot ${swapFor.slot_no})`} start={swapFor.start_date} value={form.give} onChange={give => setForm({ ...form, give })}/>
        <label>Colleague<select value={form.partner} onChange={e => setForm({ ...form, partner: e.target.value, take: 0 })}>
          <option value="">{partners === null ? 'Loading…' : partners.length ? 'Choose a colleague' : 'No approved Long Vacations available'}</option>
          {(partners || []).map(p => <option key={p.id} value={p.id}>{p.name} · Slot {p.slot_no} ({label(p.start_date)} – {label(p.end_date)})</option>)}</select></label>
        {partner && <HalfPicker legend={`You take (${partner.name}, slot ${partner.slot_no})`} start={partner.start_date} value={form.take} onChange={take => setForm({ ...form, take })}/>}
        {error && <p className="lv-error" role="alert">{error}</p>}
        <footer><button type="button" className="lv-button" disabled={busy} onClick={onCloseSwap}>Back</button><button type="submit" disabled={busy} className="lv-button primary">{busy ? 'Saving…' : 'Send swap request'}</button></footer>
      </form></Dialog>}
    {act && <Dialog title={title[act.action]} busy={busy} onClose={() => { if (!busy) setAct(null); }}>
      <form onSubmit={decide} className="lv-form">{describe(act.swap)}
        {act.action === 'approve' && <p className="lv-hint">Both vacations will be updated automatically.</p>}
        {['approve', 'reject'].includes(act.action) && <label>{act.action === 'reject' ? 'Reason for rejection' : 'Review note (optional)'}<textarea maxLength={2000} rows={3} value={note} onChange={e => setNote(e.target.value)}/></label>}
        {error && <p className="lv-error" role="alert">{error}</p>}
        <footer><button type="button" className="lv-button" disabled={busy} onClick={() => setAct(null)}>Back</button><button type="submit" disabled={busy} className={`lv-button ${['reject', 'decline'].includes(act.action) ? 'danger' : 'primary'}`}>{busy ? 'Saving…' : 'Confirm'}</button></footer>
      </form></Dialog>}
  </>;
}
