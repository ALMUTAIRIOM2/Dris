import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { api } from './api.js';

export const MAX_PHOTOS = 6;

// Shrink a camera photo to a JPEG data URL (max 1280px side) so uploads stay small.
export function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let quality = 0.72, data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > 900000 && quality > 0.3) { quality -= 0.1; data = canvas.toDataURL('image/jpeg', quality); }
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not a readable image.')); };
    img.src = url;
  });
}

function AddPhotoButton({ C, disabled, onPick, label = 'Add photo' }) {
  const input = useRef(null), [busy, setBusy] = useState(false);
  const pick = async e => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try { for (const f of files) await onPick(await compressImage(f)); } catch (err) { alert(err.message); } finally { setBusy(false); }
  };
  return <>
    <input ref={input} type="file" accept="image/*" multiple hidden onChange={pick}/>
    <button type="button" disabled={disabled || busy} onClick={() => input.current.click()} className="flex items-center justify-center gap-1.5 rounded-lg font-semibold"
      style={{ width: 72, height: 72, border: `1.5px dashed ${C.lineStrong}`, color: C.muted, fontSize: 11, background: C.canvas, opacity: disabled ? .5 : 1, flexDirection: 'column' }}>
      <Camera size={18}/>{busy ? 'Saving…' : label}</button></>;
}

function Thumb({ C, src, onOpen, onRemove }) {
  return <div className="relative" style={{ width: 72, height: 72 }}>
    {src ? <img src={src} alt="Ticket photo" onClick={onOpen} className="rounded-lg cursor-pointer" style={{ width: 72, height: 72, objectFit: 'cover', border: `1px solid ${C.line}` }}/>
      : <div className="rounded-lg" style={{ width: 72, height: 72, background: C.sunken }}/>}
    {onRemove && <button type="button" aria-label="Remove photo" onClick={onRemove} className="absolute rounded-full flex items-center justify-center"
      style={{ top: -6, right: -6, width: 20, height: 20, background: C.red, color: '#fff' }}><X size={12}/></button>}
  </div>;
}

function Lightbox({ src, onClose }) {
  return <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,.85)' }} onClick={onClose}>
    <img src={src} alt="Ticket photo" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 8 }}/>
    <button type="button" aria-label="Close photo" className="absolute top-4 right-4 p-2 rounded-full" style={{ background: 'rgba(255,255,255,.15)', color: '#fff' }}><X size={20}/></button>
  </div>;
}

// Photo picker for the new-ticket form: photos stay in memory until the ticket is submitted.
export function PhotoPicker({ C, photos, setPhotos }) {
  const [open, setOpen] = useState(null);
  return <div className="flex flex-wrap gap-2.5">
    {photos.map((p, i) => <Thumb key={i} C={C} src={p} onOpen={() => setOpen(p)} onRemove={() => setPhotos(photos.filter((_, j) => j !== i))}/>)}
    {photos.length < MAX_PHOTOS && <AddPhotoButton C={C} onPick={p => setPhotos(list => list.length < MAX_PHOTOS ? [...list, p] : list)}/>}
    {open && <Lightbox src={open} onClose={() => setOpen(null)}/>}
  </div>;
}

const cache = new Map();
// Photos of an existing ticket, loaded on demand; managers can add more.
export function TicketPhotoGallery({ C, ticket, canAdd, onAdded }) {
  const [srcs, setSrcs] = useState({}), [open, setOpen] = useState(null), [error, setError] = useState('');
  const ids = ticket.photos || [];
  useEffect(() => {
    let alive = true;
    ids.forEach(id => {
      if (cache.has(id)) { setSrcs(s => ({ ...s, [id]: cache.get(id) })); return; }
      api.ticketPhoto(id).then(r => { cache.set(id, r.data); if (alive) setSrcs(s => ({ ...s, [id]: r.data })); }).catch(() => {});
    });
    return () => { alive = false; };
  }, [ids.join(',')]);
  if (!ids.length && !canAdd) return null;
  const add = async data => {
    setError('');
    try { const r = await api.addTicketPhoto(ticket.id, data); cache.set(r.photo, data); onAdded(ticket.id, r.photo); }
    catch (e) { setError(e.message); }
  };
  return <div className="mb-5">
    <div className="mb-2.5" style={{ fontSize: 10.5, fontWeight: 700, color: C.muted, letterSpacing: '.07em', textTransform: 'uppercase' }}>Photos ({ids.length})</div>
    <div className="flex flex-wrap gap-2.5">
      {ids.map(id => <Thumb key={id} C={C} src={srcs[id]} onOpen={() => srcs[id] && setOpen(srcs[id])}/>)}
      {canAdd && ids.length < MAX_PHOTOS && <AddPhotoButton C={C} onPick={add}/>}
    </div>
    {error && <p className="mt-2" style={{ fontSize: 12, color: C.red }}>{error}</p>}
    {open && <Lightbox src={open} onClose={() => setOpen(null)}/>}
  </div>;
}
