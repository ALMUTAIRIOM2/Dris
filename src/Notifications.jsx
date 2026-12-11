import React, { useEffect, useState } from 'react';
import { Bell, Calendar, Wrench, ClipboardCheck, AlertTriangle } from 'lucide-react';
import { api } from './api.js';
import { hasLeaveAccess, isReviewer, canSubmitLeave } from '../shared/leave.js';
import { canManageTickets } from '../shared/users.js';

const today = () => new Date().toISOString().slice(0, 10);
const recent = iso => iso && Date.now() - Date.parse(iso) < 7 * 86400000;

// Bell in the top bar: live items built from leave requests, equipment and tickets.
export default function Notifications({ user, equipment = [], tickets = [], onGo, colors }) {
  const [open, setOpen] = useState(false), [leaves, setLeaves] = useState([]), [swaps, setSwaps] = useState([]);
  useEffect(() => {
    if (!hasLeaveAccess(user)) return;
    let alive = true;
    const load = () => { api.leaves().then(r => { if (alive) setLeaves(r.requests || []); }).catch(() => {}); api.leaveSwaps().then(r => { if (alive) setSwaps(r.swaps || []); }).catch(() => {}); };
    load(); const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [user?.id]);
  const items = [];
  swaps.filter(s => s.status === 'Pending Partner' && s.partner_id === user.id).forEach(s =>
    items.push({ icon: Calendar, text: `${s.requester_name} asked to swap 2 weeks of Long Vacation with you`, page: 'leaves' }));
  const swapN = isReviewer(user) ? swaps.filter(s => s.status === 'Pending Supervisor' && ![s.requester_id, s.partner_id].includes(user.id)).length : 0;
  if (swapN) items.push({ icon: Calendar, text: `${swapN} vacation ${swapN === 1 ? 'swap is' : 'swaps are'} waiting for your approval`, page: 'leaves' });
  swaps.filter(s => [s.requester_id, s.partner_id].includes(user.id) && ['Approved', 'Rejected', 'Declined'].includes(s.status) && recent(s.updated_at)).forEach(s =>
    items.push({ icon: Calendar, text: `Vacation swap with ${s.requester_id === user.id ? s.partner_name : s.requester_name} was ${s.status.toLowerCase()}`, page: 'leaves', tone: s.status === 'Approved' ? 'ok' : 'bad' }));
  if (isReviewer(user)) {
    const n = leaves.filter(l => l.status === 'Pending' && l.user_id !== user.id).length;
    if (n) items.push({ icon: Calendar, text: `${n} leave ${n === 1 ? 'request is' : 'requests are'} waiting for your approval`, page: 'leaves' });
  }
  if (canSubmitLeave(user)) {
    leaves.filter(l => l.user_id === user.id && ['Approved', 'Rejected'].includes(l.status) && recent(l.reviewed_at)).forEach(l =>
      items.push({ icon: Calendar, text: `Your ${l.type}${l.slot_no ? ` (slot ${l.slot_no})` : ''} was ${l.status.toLowerCase()}`, page: 'leaves', tone: l.status === 'Approved' ? 'ok' : 'bad' }));
  }
  const pending = equipment.filter(e => e.lastInspection !== today()).length;
  if (pending) items.push({ icon: ClipboardCheck, text: `${pending} ${pending === 1 ? 'asset needs' : 'assets need'} a daily inspection`, page: 'inspection' });
  const maint = equipment.filter(e => e.status === 'Maintenance').length;
  if (maint) items.push({ icon: AlertTriangle, text: `${maint} ${maint === 1 ? 'asset is' : 'assets are'} under maintenance`, page: 'dashboard', tone: 'bad' });
  if (canManageTickets(user)) {
    const openT = tickets.filter(t => t.status !== 'Closed').length;
    if (openT) items.push({ icon: Wrench, text: `${openT} open maintenance ${openT === 1 ? 'ticket' : 'tickets'}`, page: 'tickets' });
  }
  const C = colors;
  return <div className="relative">
    <button type="button" aria-label={`Notifications (${items.length})`} aria-expanded={open} onClick={() => setOpen(!open)} className="relative p-2 rounded-lg" style={{ color: C.muted }}><Bell size={18}/>
      {items.length > 0 && <span className="absolute top-1.5 right-1.5 rounded-full flex items-center justify-center" style={{ minWidth: 14, height: 14, padding: '0 3px', background: C.red, color: '#fff', fontSize: 9, fontWeight: 700, border: `2px solid ${C.paper}` }}>{items.length}</span>}</button>
    {open && <><div className="fixed inset-0 z-30" onClick={() => setOpen(false)}/>
      <div className="absolute right-0 mt-2 rounded-lg overflow-hidden z-40" style={{ width: 300, maxWidth: 'calc(100vw - 24px)', background: C.paper, border: `1px solid ${C.line}`, boxShadow: '0 12px 32px rgba(15,23,42,.14)' }}>
        <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.line}`, fontSize: 13, fontWeight: 700, color: C.ink }}>Notifications</div>
        {items.length ? items.map((it, i) => { const I = it.icon; return <button key={i} type="button" onClick={() => { setOpen(false); onGo(it.page); }} className="w-full flex items-start gap-3 px-4 py-3 text-left" style={{ borderBottom: i < items.length - 1 ? `1px solid ${C.line}` : 0 }}>
          <I size={16} style={{ marginTop: 2, flex: 'none', color: it.tone === 'bad' ? C.red : it.tone === 'ok' ? C.green : C.blue }}/><span style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.45 }}>{it.text}</span></button>; })
          : <div className="px-4 py-6 text-center" style={{ fontSize: 12.5, color: C.muted }}>You're all caught up.</div>}
      </div></>}
  </div>;
}
