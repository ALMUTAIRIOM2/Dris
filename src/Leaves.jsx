import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, Plus, RefreshCw, ChevronLeft, ChevronRight, Check, X, Download, Clock } from 'lucide-react';
import { api } from './api.js';
import { LEAVE_TYPES, LEAVE_SLOTS, isReviewer, canReview, canSubmitLeave, hasLeaveAccess, calendarDays, validateLeave } from '../shared/leave.js';
import LeaveSwaps, { halfName } from './LeaveSwaps.jsx';
import './leaves.css';

const submittedLabel = value => { const d = new Date(value); return { day: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Riyadh' }), time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) }; };
const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const dateLabel = value => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const riyadhDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const blankRequest = { type: LEAVE_TYPES[0], slot: 0, reason: '' };
const monthBounds = month => {
  const [year, number] = month.split('-').map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
};

export const SlotBadge = ({ type, n }) => <span className={`lv-slot-badge ${type === 'Short Vacation' ? 'short' : 'long'}`} aria-label={`Slot ${n}`}>{n}</span>;

export function LeaveCountdown({ user }) {
  if (!hasLeaveAccess(user)) return null;
  return <CountdownCard user={user}/>;
}

function CountdownCard({ user }) {
  const [rows, setRows] = useState(null), [now, setNow] = useState(Date.now());
  useEffect(() => { api.leaves().then(r => setRows(r.requests.filter(x => x.user_id === user.id && x.status === 'Approved'))).catch(() => setRows([])); }, [user.id]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (!rows) return null;
  const today = riyadhDate();
  const current = rows.find(r => r.start_date <= today && r.end_date >= today);
  const next = rows.filter(r => r.start_date > today).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  let body;
  if (current) body = <strong>Leave in progress · {current.type} until {dateLabel(current.end_date)}</strong>;
  else if (!next) body = <strong>No upcoming approved leave</strong>;
  else {
    const ms = Math.max(0, Date.parse(`${next.start_date}T00:00:00+03:00`) - now), m = Math.floor(ms / 60000);
    body = <><strong>{Math.floor(m / 1440)}d {Math.floor(m / 60) % 24}h {m % 60}m</strong><small>until {next.type} · starts {dateLabel(next.start_date)} (Asia/Riyadh)</small></>;
  }
  return <div className="lv-card lv-countdown" role="status"><span><Clock size={16}/> Next approved leave</span>{body}</div>;
}

export function Dialog({ title, onClose, busy, children }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog className="leave-dialog" ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="leave-dialog-head"><h2>{title}</h2><button type="button" className="lv-icon" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={20}/></button></div>
    {children}
  </dialog>;
}

function exportRequests(rows) {
  const cell = value => `"${String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const data = [['Employee', 'Department', 'Leave type', 'Start date', 'End date', 'Calendar days', 'Status'],
    ...rows.map(row => [row.name, row.department, row.type, row.start_date, row.end_date, row.days, row.status])];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + data.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'leave-requests.csv'; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export default function Leaves({ user }) {
  if (!hasLeaveAccess(user)) return <section className="leaves"><div className="lv-card lv-empty"><h2>Leave management is not available for this account.</h2></div></section>;
  return <LeavesModule user={user}/>;
}

function LeavesModule({ user }) {
  const submitter = canSubmitLeave(user);
  const [tab, setTab] = useState(submitter ? 'mine' : 'approvals');
  const [requests, setRequests] = useState([]), [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('All'), [search, setSearch] = useState('');
  const [month, setMonth] = useState(() => riyadhDate().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(() => riyadhDate());
  const [dialog, setDialog] = useState(null), [form, setForm] = useState(blankRequest), [note, setNote] = useState('');
  const [saving, setSaving] = useState(false), [formError, setFormError] = useState(''), [booked, setBooked] = useState([]);
  const [swapFor, setSwapFor] = useState(null), [swapVersion, setSwapVersion] = useState(0);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    try {
      if (tab === 'calendar') {
        const { from, to } = monthBounds(month);
        const result = await api.leaveCalendar(from, to);
        if (version === loadVersion.current) setEntries(result.entries);
      } else {
        const result = await api.leaves();
        if (version === loadVersion.current) { setRequests(result.requests); setSwapVersion(v => v + 1); }
      }
    } catch (err) { if (version === loadVersion.current) setError(err.message); }
    finally { if (version === loadVersion.current) setLoading(false); }
  }, [tab, month]);
  useEffect(() => { load(); return () => { loadVersion.current++; }; }, [load]);
  const mine = requests.filter(row => row.user_id === user.id);
  const reviewable = isReviewer(user) ? requests.filter(row => canReview(user, row)) : requests;
  const base = tab === 'mine' ? mine : reviewable;
  const slotRank = {};
  const slotCount = {};
  [...requests].filter(row => row.slot_no && row.status === 'Pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).forEach(row => {
    const key = `${row.type}|${row.slot_no}|${row.half || 0}`;
    slotCount[key] = (slotCount[key] || 0) + 1; slotRank[row.id] = slotCount[key];
  });
  const rankOf = row => { const key = `${row.type}|${row.slot_no}|${row.half || 0}`; return slotCount[key] > 1 ? slotRank[row.id] : null; };
  const shown = base.filter(row => (filter === 'All' || row.status === filter) && `${row.name} ${row.department} ${row.type}`.toLowerCase().includes(search.toLowerCase()));
  const changeTab = next => { setTab(next); setFilter('All'); setSearch(''); setNotice(''); };
  const open = (action, row) => { setDialog({ action, row }); setForm(blankRequest); setNote(''); setFormError(''); if (action === 'request') { setBooked([]); api.leaveSlots().then(r => setBooked(r.booked)).catch(err => setFormError(err.message)); } };
  const save = async event => {
    event.preventDefault();
    if (saving) return;
    if (dialog.action === 'request') { const validation = validateLeave(form); if (validation) { setFormError(validation); return; } }
    setSaving(true); setFormError('');
    try {
      if (dialog.action === 'request') await api.requestLeave(form);
      else await api.reviewLeave(dialog.row.id, dialog.action, note);
      setDialog(null);
      setNotice(dialog.action === 'request' ? 'Request submitted. Your supervisor can now review it.' : 'Request updated successfully.');
      await load();
    } catch (err) { setFormError(err.message); }
    finally { setSaving(false); }
  };
  const moveMonth = delta => {
    const [year, number] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
    setMonth(next); setSelectedDay(`${next}-01`);
  };
  const { from, to } = monthBounds(month);
  const firstDay = new Date(`${from}T12:00:00Z`).getUTCDay();
  const days = Array.from({ length: Number(to.slice(8)) }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`);
  const away = day => entries.filter(entry => entry.start_date <= day && entry.end_date >= day);
  return <section className="leaves">
    <header className="lv-heading"><div><p className="lv-eyebrow">TEAM & TIME OFF</p><h1>Leave management</h1><p>Request time off, follow decisions and plan department coverage.</p></div>
      {submitter && <button className="lv-button primary" onClick={() => open('request')}><Plus size={16}/> Request leave</button>}</header>
    {submitter && <LeaveCountdown user={user}/>}
    <div className="lv-tabs" role="tablist" aria-label="Leave sections">
      {submitter && <button role="tab" aria-selected={tab === 'mine'} onClick={() => changeTab('mine')}>My requests</button>}
      {!submitter && <button role="tab" aria-selected={tab === 'approvals'} onClick={() => changeTab('approvals')}>{isReviewer(user) ? 'Approvals' : 'All requests'}</button>}
      <button role="tab" aria-selected={tab === 'calendar'} onClick={() => changeTab('calendar')}>Team calendar</button>
    </div>
    {notice && <div className="lv-notice" role="status">{notice}</div>}
    {error && <div className="lv-error" role="alert">{error} <button className="lv-button" onClick={load}>Try again</button></div>}
    {tab !== 'calendar' && <>
      <div className="lv-stats">{['Pending', 'Approved', 'Rejected'].map(status => <div className="lv-card" key={status}><span>{status}</span><strong>{loading || error ? '—' : base.filter(row => row.status === status).length}</strong><small>{tab === 'mine' ? 'Your requests' : isReviewer(user) ? 'Requests you can review' : 'All requests (view only)'}</small></div>)}</div>
      {tab === 'approvals' && <p className="lv-hint">{isReviewer(user) ? 'All staff requests. Only the supervisor can approve or reject.' : 'View only. Approvals are handled by the supervisor.'}</p>}
      <div className="lv-toolbar"><input aria-label="Search leave requests" placeholder="Search employee, department or type" value={search} onChange={event => setSearch(event.target.value)}/>
        <select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>{['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'].map(value => <option key={value}>{value}</option>)}</select>
        <button className="lv-button" disabled={loading} onClick={load}><RefreshCw size={15}/> Refresh</button>
        <button className="lv-button" disabled={loading || !!error || !shown.length} onClick={() => exportRequests(shown)}><Download size={15}/> Export CSV</button></div>
      <div className="lv-card lv-table-wrap">
        {loading ? <div className="lv-empty" role="status">Loading requests…</div> : error ? <div className="lv-empty">Requests could not be loaded.</div> : !shown.length ? <div className="lv-empty"><Calendar size={32}/><h2>{tab === 'mine' ? 'No leave requests' : 'No requests to review'}</h2><p>{tab === 'mine' ? 'Your submitted leave requests will appear here.' : 'Employee requests will appear here when they are submitted.'}</p></div> :
          <table className="lv-table"><thead><tr>{['Employee', 'Leave', 'Dates', 'Submitted', 'Days', 'Status', 'Review', ''].map((label, index) => <th key={index}>{label}</th>)}</tr></thead><tbody>{shown.map(row => <tr key={row.id}>
            <td><strong>{row.name}</strong><small>{row.department || 'No department'}</small></td>
            <td>{row.type}{row.slot_no && <small className="lv-slot-line"><SlotBadge type={row.type} n={row.slot_no}/> Slot{row.half ? ` · ${halfName(row.half)}` : ''}</small>}{row.reason && <details><summary>Employee notes</summary><p className="lv-note">{row.reason}</p></details>}</td>
            <td className="lv-nowrap">{dateLabel(row.start_date)}<small>to {dateLabel(row.end_date)}</small></td>
            <td className="lv-nowrap">{row.created_at ? <>{submittedLabel(row.created_at).day}<small>{submittedLabel(row.created_at).time}{rankOf(row) && <span className={`lv-rank ${rankOf(row) === 1 ? 'first' : ''}`} title={`${ordinal(rankOf(row))} to request this slot`}>{ordinal(rankOf(row))}</span>}</small></> : '—'}</td>
            <td>{row.days}<small>calendar</small></td><td><span className={`lv-badge ${row.status.toLowerCase()}`}>{row.status}</span></td>
            <td>{row.reviewer_name || '—'}{row.review_note && <p className="lv-note">{row.review_note}</p>}</td>
            <td>{row.status === 'Approved' && tab === 'mine' && row.type === 'Long Vacation' && !row.half && row.slot_no && <button className="lv-button" onClick={() => setSwapFor(row)}>Swap 2 weeks</button>}{row.status === 'Pending' && <div className="lv-actions">{row.user_id === user.id ? <button className="lv-button" onClick={() => open('cancel', row)}>Cancel request</button> : canReview(user, row) && <><button className="lv-button" onClick={() => open('approve', row)}><Check size={14}/> Approve</button><button className="lv-button danger" onClick={() => open('reject', row)}>Reject</button></>}</div>}{row.status === 'Approved' && tab !== 'mine' && canReview(user, row) && <div className="lv-actions"><button className="lv-button" onClick={() => open('revoke', row)}>Undo approval</button></div>}</td>
          </tr>)}</tbody></table>}
      </div><LeaveSwaps user={user} swapFor={swapFor} onCloseSwap={() => setSwapFor(null)} onChanged={load} version={swapVersion}/><p className="lv-hint">Days include both dates and weekends. These are calendar days, not a leave-balance calculation. Only pending requests can be cancelled here.</p>
    </>}
    {tab === 'calendar' && <>
      <div className="lv-toolbar"><button className="lv-button" aria-label="Previous month" disabled={month <= '2000-01'} onClick={() => moveMonth(-1)}><ChevronLeft size={16}/></button><h2>{new Date(`${from}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2><button className="lv-button" aria-label="Next month" disabled={month >= '2100-12'} onClick={() => moveMonth(1)}><ChevronRight size={16}/></button><button className="lv-button" onClick={() => { setMonth(riyadhDate().slice(0, 7)); setSelectedDay(riyadhDate()); }}>Today</button><button className="lv-button" disabled={loading} onClick={load}><RefreshCw size={15}/> Refresh</button></div>
      <p className="lv-hint">Approved leave only · {['Supervisor', 'Manager', 'Operations'].includes(user.role) ? 'All departments' : user.department || 'Your leave'} · Select a date to see everyone away.</p>
      {loading ? <div className="lv-card lv-empty" role="status">Loading calendar…</div> : !error && <div className="lv-calendar-layout"><div className="lv-card lv-calendar">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div className="lv-weekday" key={day}>{day}</div>)}
        {Array.from({ length: firstDay }, (_, index) => <div className="lv-day blank" key={`blank-${index}`}/>)}
        {days.map(day => { const people = away(day); return <button key={day} className={`lv-day ${selectedDay === day ? 'selected' : ''} ${day === riyadhDate() ? 'today' : ''}`} onClick={() => setSelectedDay(day)} aria-label={`${dateLabel(day)}, ${people.length} on leave`} aria-pressed={selectedDay === day}>
          <span className="lv-day-number">{Number(day.slice(8))}</span>{people.slice(0, 2).map(person => <span className="lv-calendar-person" key={person.id}>{person.name}</span>)}{people.length > 2 && <small>+{people.length - 2} more</small>}{people.length > 0 && <span className="lv-mobile-count">{people.length} away</span>}</button>; })}</div>
        <aside className="lv-card lv-day-detail"><Calendar size={23}/><h2>{dateLabel(selectedDay)}</h2><p>{away(selectedDay).length} on approved leave</p>{away(selectedDay).length ? <ul>{away(selectedDay).map(person => <li key={person.id}><strong>{person.name}</strong><small>{person.department}</small><small>{dateLabel(person.start_date)} – {dateLabel(person.end_date)}</small></li>)}</ul> : <p className="lv-hint">No approved leave on this date.</p>}</aside></div>}
    </>}
    {dialog && <Dialog title={dialog.action === 'request' ? 'Request leave' : dialog.action === 'revoke' ? 'Undo approval' : `${dialog.action === 'approve' ? 'Approve' : dialog.action === 'reject' ? 'Reject' : 'Cancel'} leave request`} busy={saving} onClose={() => { if (!saving) setDialog(null); }}>
      <form onSubmit={save} className="lv-form">
        {dialog.action === 'request' ? <><label>Leave type<select value={form.type} onChange={event => setForm({ ...form, type: event.target.value, slot: 0 })}>{LEAVE_TYPES.map(type => <option key={type}>{type}</option>)}</select></label>
          <fieldset className="lv-slots"><legend>Vacation slot</legend><div role="radiogroup" aria-label="Vacation slot" className="lv-slot-list">{LEAVE_SLOTS[form.type].map(([start, end], index) => { const n = index + 1, taken = booked.some(b => b.type === form.type && b.slot_no === n); return <button type="button" role="radio" aria-checked={form.slot === n} key={n} disabled={taken} className={`lv-slot ${form.slot === n ? 'selected' : ''}`} onClick={() => setForm({ ...form, slot: n })}><SlotBadge type={form.type} n={n}/><span className="lv-slot-dates"><mark className="lv-slot-mark">{dateLabel(start)} – {dateLabel(end)}</mark></span><span className={`lv-slot-state ${taken ? 'booked' : ''}`}>{taken ? 'Booked' : 'Available'}</span></button>; })}</div></fieldset>
          {form.slot > 0 && <div className="lv-duration"><Clock size={16}/> {calendarDays(...LEAVE_SLOTS[form.type][form.slot - 1])} calendar days <small>Includes weekends and both dates</small></div>}
          <label>Notes (optional)<textarea maxLength={2000} rows={3} value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })}/></label><p className="lv-hint">Your request will be sent for review. Submission does not mean approval.</p></> : <><p><strong>{dialog.row.name}</strong> · {dialog.row.type}</p><p>{dateLabel(dialog.row.start_date)} – {dateLabel(dialog.row.end_date)}</p>
          {dialog.action === 'revoke' && <p>This approved leave will go back to <strong>Pending</strong> and its slot will be free again. You can approve or reject it afterwards. The employee will be notified.</p>}{dialog.action === 'cancel' ? <p>This pending request will be cancelled. You can submit a new request afterwards.</p> : <label>{dialog.action === 'reject' ? 'Reason for rejection' : dialog.action === 'revoke' ? 'Note to the employee (optional)' : 'Review note (optional)'}<textarea required={dialog.action === 'reject'} maxLength={2000} rows={3} value={note} onChange={event => setNote(event.target.value)}/></label>}</>}
        {formError && <p className="lv-error" role="alert">{formError}</p>}
        <footer><button type="button" className="lv-button" disabled={saving} onClick={() => setDialog(null)}>Back</button><button type="submit" disabled={saving} className={`lv-button ${['reject', 'revoke'].includes(dialog.action) ? 'danger' : 'primary'}`}>{saving ? 'Saving…' : dialog.action === 'request' ? 'Submit request' : 'Confirm'}</button></footer>
      </form>
    </Dialog>}
  </section>;
}
