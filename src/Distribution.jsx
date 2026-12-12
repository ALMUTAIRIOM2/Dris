import React, { useState } from 'react';
import { Printer, MapPin } from 'lucide-react';
import { api } from './api.js';
import { Dialog } from './Leaves.jsx';

const TOWERS = ['A', 'B', 'C'];
const FLOORS = ['G', ...Array.from({ length: 12 }, (_, i) => String(i + 1))];
const DEPT = 'X-Ray Department';
const floorLabel = f => (f === 'G' ? 'Ground Floor' : `Floor ${f}`);

// "Tower B · Floor 5 · B52" -> { tower:'B', floor:'5', note:'B52' }; anything else is "elsewhere".
export function parseLocation(loc = '') {
  const m = /^Tower ([A-Z]) · (?:Ground Floor|Floor (\d+))(?: · (.+))?$/.exec(loc);
  return m ? { tower: m[1], floor: m[2] || 'G', note: m[3] || '' } : null;
}
const buildLocation = ({ tower, floor, note }) => tower === 'dept' ? DEPT : [`Tower ${tower}`, floorLabel(floor), note.trim()].filter(Boolean).join(' · ');

export default function Distribution({ C, equipment, canEdit, onMoved }) {
  const portables = equipment.filter(e => e.kind === 'Portable');
  const placed = portables.map(e => ({ e, at: parseLocation(e.dept) }));
  const floors = FLOORS.filter(f => placed.some(p => p.at?.floor === f));
  const elsewhere = placed.filter(p => !p.at);
  const [move, setMove] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const open = e => { if (!canEdit) return; const at = parseLocation(e.dept); setError(''); setMove({ e, tower: at?.tower || 'dept', floor: at?.floor || 'G', note: at?.note || '' }); };
  const save = async ev => {
    ev.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { const loc = buildLocation(move); await api.moveEquipment(move.e.id, loc); onMoved(move.e.id, loc); setMove(null); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const chip = e => {
    const at = parseLocation(e.dept), ge = /GE/i.test(e.model);
    return <div key={e.id} role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined} onClick={() => open(e)} onKeyDown={ev => { if (ev.key === 'Enter') open(e); }} className="w-full text-left rounded px-2.5 py-2"
      style={{ background: C.paper, border: `1px solid ${C.line}`, borderLeft: `3px solid ${ge ? C.blue : C.green}`, cursor: canEdit ? 'pointer' : 'default', minHeight: 44 }}>
      <div style={{ fontSize: 13.5, fontWeight: 600, color: C.ink }}>{e.name}</div>
      <div style={{ fontSize: 12.5, color: C.muted }}>{e.model}{at?.note ? ` · ${at.note}` : ''}</div></div>;
  };
  const cell = { padding: 8, borderTop: `1px solid ${C.line}`, borderLeft: `1px solid ${C.line}`, verticalAlign: 'top' };
  return <div className="max-w-5xl">
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5 pb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
      <div><div style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>ASSETS</div>
        <h1 style={{ fontSize: 23, fontWeight: 600, color: C.ink }}>Portable distribution</h1>
        <p style={{ fontSize: 14, color: C.muted }}>Where each portable machine is stationed, by tower and floor.{canEdit ? ' Tap a machine to move it.' : ''}</p></div>
      <button type="button" className="lv-button" onClick={() => window.print()}><Printer size={15}/> Print</button>
    </div>
    <div className="rounded overflow-x-auto" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
      <table className="w-full" style={{ borderCollapse: 'collapse', minWidth: 560, tableLayout: 'fixed' }}>
        <thead><tr>{['Floor', ...TOWERS.map(t => `Tower ${t}`)].map((h, i) => <th key={h} style={{ padding: '10px 8px', background: C.sunken, color: C.ink2, fontSize: 13, fontWeight: 600, borderBottom: `1px solid ${C.line}`, width: i ? 'auto' : 70, borderLeft: i ? `1px solid ${C.line}` : 0 }}>{h}</th>)}</tr></thead>
        <tbody>{floors.map(f => <tr key={f}>
          <td style={{ ...cell, borderLeft: 0, textAlign: 'center', verticalAlign: 'middle', fontWeight: 700, color: C.ink, background: C.sunken }}>{f}</td>
          {TOWERS.map(t => <td key={t} style={cell}><div className="flex flex-col gap-1.5">{placed.filter(p => p.at?.floor === f && p.at.tower === t).map(p => chip(p.e))}</div></td>)}
        </tr>)}
        {!floors.length && <tr><td colSpan={4} style={{ padding: 24, textAlign: 'center', color: C.muted, fontSize: 13 }}>No portables are assigned to a tower yet.</td></tr>}</tbody>
      </table>
    </div>
    {elsewhere.length > 0 && <div className="mt-4 rounded p-4" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-1.5 mb-2.5" style={{ fontSize: 14, fontWeight: 600, color: C.ink }}><MapPin size={15}/> In the department or elsewhere</div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))' }}>{elsewhere.map(p => <div key={p.e.id}>{chip(p.e)}<div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{p.e.dept || 'No location'}</div></div>)}</div>
    </div>}
    {move && <Dialog title={`Move ${move.e.name}`} busy={busy} onClose={() => { if (!busy) setMove(null); }}>
      <form onSubmit={save} className="lv-form">
        <label>Location<select value={move.tower} onChange={e => setMove({ ...move, tower: e.target.value })}>
          {TOWERS.map(t => <option key={t} value={t}>Tower {t}</option>)}<option value="dept">{DEPT}</option></select></label>
        {move.tower !== 'dept' && <>
          <label>Floor<select value={move.floor} onChange={e => setMove({ ...move, floor: e.target.value })}>{FLOORS.map(f => <option key={f} value={f}>{floorLabel(f)}</option>)}</select></label>
          <label>Note (optional)<input maxLength={40} value={move.note} placeholder="e.g. Resus, Inside OR, B52" onChange={e => setMove({ ...move, note: e.target.value })}/></label></>}
        <p className="lv-hint">New location: <strong>{buildLocation(move)}</strong></p>
        {error && <p className="lv-error" role="alert">{error}</p>}
        <footer><button type="button" className="lv-button" disabled={busy} onClick={() => setMove(null)}>Back</button><button type="submit" disabled={busy} className="lv-button primary">{busy ? 'Saving…' : 'Save location'}</button></footer>
      </form></Dialog>}
  </div>;
}
