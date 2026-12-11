import React, { useEffect, useState } from 'react';
import { Sun, Moon, Type, Palette, ScanFace, Bell, Trash2, Check } from 'lucide-react';
import { api } from './api.js';
import { ACCENTS, accent, textSize, setPref, passkeySupported, markPasskey, deviceName, registerPasskey, pushSupported, pushState, enablePush, disablePush, isIos, isStandalone } from './device.js';

const SIZES = [['small', 'Small', 13], ['normal', 'Normal', 15], ['large', 'Large', 17], ['xlarge', 'Extra large', 19]];
const ACCENT_NAMES = { blue: 'Blue', purple: 'Purple', teal: 'Teal', rose: 'Rose' };

function Section({ C, icon: Icon, title, desc, children }) {
  return <div className="rounded-lg p-5" style={{ background: C.paper, border: `1px solid ${C.line}` }}>
    <div className="flex items-start gap-3 mb-4"><div className="rounded-lg flex items-center justify-center shrink-0" style={{ width: 34, height: 34, background: C.blue50, color: C.blue }}><Icon size={17}/></div>
      <div><div style={{ fontSize: 14.5, fontWeight: 700, color: C.ink }}>{title}</div><div style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.5 }}>{desc}</div></div></div>
    {children}</div>;
}
const Choice = ({ C, on, onClick, children }) => <button type="button" onClick={onClick} aria-pressed={on} className="rounded-lg flex items-center justify-center gap-2 font-semibold"
  style={{ minHeight: 44, padding: '8px 12px', fontSize: 13, background: on ? C.blue50 : C.paper, color: on ? C.blue : C.ink2, border: `1.5px solid ${on ? C.blue : C.line}` }}>{children}</button>;

export default function Preferences({ C, dark }) {
  const [keys, setKeys] = useState(null), [push, setPush] = useState('…'), [busy, setBusy] = useState(''), [msg, setMsg] = useState(null);
  const loadKeys = () => api.passkey({ action: 'list' }).then(r => { setKeys(r.passkeys); if (r.passkeys.some(k => k.device === deviceName())) markPasskey(true); }).catch(() => setKeys([]));
  useEffect(() => { loadKeys(); pushState().then(setPush).catch(() => setPush('unsupported')); }, []);
  const run = async (name, fn, ok) => { setBusy(name); setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(''); } };
  const btn = (primary) => ({ minHeight: 40, padding: '8px 14px', fontSize: 13, fontWeight: 600, borderRadius: 8, background: primary ? C.blue : C.paper, color: primary ? '#fff' : C.ink2, border: `1px solid ${primary ? C.blue : C.line}` });
  const needsInstall = isIos() && !isStandalone();
  return <div className="max-w-3xl space-y-4">
    {msg && <div role="status" className="rounded-lg px-4 py-3" style={{ fontSize: 13, background: msg.ok ? C.green50 : C.red50, color: msg.ok ? C.green : C.red }}>{msg.text}</div>}

    <Section C={C} icon={dark ? Moon : Sun} title="Theme" desc="Light or dark appearance on this device.">
      <div className="grid grid-cols-2 gap-2">
        <Choice C={C} on={!dark} onClick={() => dark && setPref('dris_theme', 'light')}><Sun size={15}/> Light</Choice>
        <Choice C={C} on={dark} onClick={() => !dark && setPref('dris_theme', 'dark')}><Moon size={15}/> Dark</Choice></div>
    </Section>

    <Section C={C} icon={Type} title="Text size" desc="Make pages easier to read. Applies to this device only.">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{SIZES.map(([k, label, px]) =>
        <Choice key={k} C={C} on={textSize() === k} onClick={() => textSize() !== k && setPref('dris_text', k)}><span style={{ fontSize: px }}>Aa</span> {label}</Choice>)}</div>
    </Section>

    <Section C={C} icon={Palette} title="Colour" desc="Main colour for buttons, links and highlights. Status colours stay the same.">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{Object.keys(ACCENTS).map(k =>
        <Choice key={k} C={C} on={accent() === k} onClick={() => accent() !== k && setPref('dris_accent', k)}>
          <span className="rounded-full flex items-center justify-center" style={{ width: 18, height: 18, background: ACCENTS[k][dark ? 'dark' : 'light'][0] }}>{accent() === k && <Check size={12} color="#fff"/>}</span>{ACCENT_NAMES[k]}</Choice>)}</div>
    </Section>

    <Section C={C} icon={ScanFace} title="Face ID / fingerprint sign-in" desc="Sign in with your face or fingerprint instead of typing your password. Your password still works.">
      {!passkeySupported() ? <p style={{ fontSize: 13, color: C.muted }}>This browser does not support Face ID sign-in.</p> : <>
        {(keys || []).map(k => <div key={k.id} className="flex items-center justify-between py-2.5" style={{ borderTop: `1px solid ${C.line}`, fontSize: 13, color: C.ink }}>
          <span><strong>{k.device || 'Device'}</strong><span style={{ color: C.muted }}> · added {new Date(k.created_at).toLocaleDateString('en-GB')}</span></span>
          <button type="button" aria-label="Remove" disabled={!!busy} onClick={() => run('rm', async () => { await api.passkey({ action: 'remove', id: k.id }); await loadKeys(); }, 'Face ID sign-in removed for that device.')} style={{ color: C.red, padding: 6 }}><Trash2 size={16}/></button></div>)}
        <button type="button" disabled={!!busy} style={{ ...btn(true), marginTop: keys?.length ? 10 : 0 }} onClick={() => run('add', async () => { await registerPasskey(); await loadKeys(); }, 'Face ID sign-in is ready. Next time tap "Sign in with Face ID".')}>
          {busy === 'add' ? 'Waiting for Face ID…' : 'Set up on this device'}</button></>}
    </Section>

    <Section C={C} icon={Bell} title="Phone notifications" desc="Get alerts even when DRIS is closed: leave decisions, swap requests and new tickets.">
      {needsInstall ? <p style={{ fontSize: 13, color: C.ink2, lineHeight: 1.6 }}>On iPhone, first add DRIS to the Home Screen: tap Share, then <strong>Add to Home Screen</strong>. Open DRIS from the new icon and come back here.</p>
        : push === 'unsupported' ? <p style={{ fontSize: 13, color: C.muted }}>This browser does not support notifications.</p>
        : push === 'denied' ? <p style={{ fontSize: 13, color: C.ink2 }}>Notifications are blocked. Allow them for DRIS in the phone or browser settings.</p>
        : <div className="flex items-center gap-3">
          <span style={{ fontSize: 13, fontWeight: 600, color: push === 'on' ? C.green : C.muted }}>{push === 'on' ? 'On for this device' : 'Off'}</span>
          {push === 'on' ? <button type="button" disabled={!!busy} style={btn(false)} onClick={() => run('push', async () => { await disablePush(); setPush('off'); }, 'Notifications turned off for this device.')}>Turn off</button>
            : <button type="button" disabled={!!busy || push === '…'} style={btn(true)} onClick={() => run('push', async () => { await enablePush(); setPush('on'); }, 'Notifications are on for this device.')}>{busy === 'push' ? 'Turning on…' : 'Turn on'}</button>}</div>}
    </Section>
  </div>;
}
