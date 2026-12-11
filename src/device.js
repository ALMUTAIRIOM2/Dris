// Device features: display preferences, Face ID sign-in (passkeys) and phone notifications.
import { api } from './api.js';

// ---- display preferences (stored per device) ----
const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
export const TEXT_SIZES = { small: 0.9, normal: 1, large: 1.12, xlarge: 1.25 };
export const ACCENTS = {
  blue:   { light: ['#0A66C2', '#0857A6', '#EBF3FC', '#D4E6F9'], dark: ['#3D8FE6', '#2F7BD0', '#12304F', '#183C62'] },
  purple: { light: ['#6D28D9', '#5B21B6', '#F3EEFD', '#E4D8FB'], dark: ['#8B5CF6', '#7C3AED', '#2A1E4A', '#352760'] },
  teal:   { light: ['#0F766E', '#115E59', '#E6F5F3', '#CCEBE7'], dark: ['#14B8A6', '#0D9488', '#0D3533', '#124541'] },
  rose:   { light: ['#BE185D', '#9D174D', '#FCEEF4', '#F9D9E7'], dark: ['#EC4899', '#DB2777', '#3D1530', '#4F1B3D'] },
};
export const textSize = () => (TEXT_SIZES[read('dris_text', 'normal')] ? read('dris_text', 'normal') : 'normal');
export const accent = () => (ACCENTS[read('dris_accent', 'blue')] ? read('dris_accent', 'blue') : 'blue');
export const textZoom = () => TEXT_SIZES[textSize()];
export function setPref(key, value) { try { localStorage.setItem(key, value); } catch {} window.dispatchEvent(new Event('dris-prefs')); }
// Accent colours as the app palette keys, plus CSS variables for stylesheet-based pages.
export function accentPalette(dark) {
  const [blue, blueDeep, blue50, blue100] = ACCENTS[accent()][dark ? 'dark' : 'light'];
  if (typeof document !== 'undefined') {
    const s = document.documentElement.style;
    s.setProperty('--accent', blue); s.setProperty('--accent-deep', blueDeep); s.setProperty('--accent-50', blue50); s.setProperty('--accent-100', blue100);
    s.setProperty('--text-zoom', String(textZoom()));
  }
  return { blue, blueDeep, blue50, blue100 };
}

// ---- Face ID / fingerprint (WebAuthn passkeys) ----
const toB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
// Remember on this device that Face ID was set up, so the sign-in button only shows where it works.
export const hasLocalPasskey = () => { try { return localStorage.getItem('dris_passkey') === '1'; } catch { return false; } };
export const markPasskey = on => { try { on ? localStorage.setItem('dris_passkey', '1') : localStorage.removeItem('dris_passkey'); } catch {} };
export const passkeySupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
export const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'This device'; };
const friendly = e => (e?.name === 'NotAllowedError' ? new Error('Cancelled or timed out.') : e?.name === 'InvalidStateError' ? new Error('Face ID is already set up on this device.') : e);

export async function registerPasskey() {
  const o = await api.passkey({ action: 'register-options' });
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: fromB64u(o.challenge), rp: { id: o.rpId, name: 'DRIS' },
      user: { id: new TextEncoder().encode(o.user.id), name: o.user.name, displayName: o.user.displayName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      timeout: 60000, attestation: 'none', excludeCredentials: o.exclude.map(id => ({ type: 'public-key', id: fromB64u(id) })),
    } });
  } catch (e) { throw friendly(e); }
  const r = cred.response;
  if (!r.getPublicKey || !r.getAuthenticatorData || !r.getPublicKey()) throw new Error('This browser cannot set up Face ID sign-in. Update the phone or use Safari / Chrome.');
  await api.passkey({ action: 'register', token: o.token, id: cred.id, clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.getAuthenticatorData()), publicKey: toB64u(r.getPublicKey()), alg: r.getPublicKeyAlgorithm(), device: deviceName() });
  markPasskey(true);
}
export async function loginWithPasskey() {
  const o = await api.passkey({ action: 'login-options' });
  let cred;
  try { cred = await navigator.credentials.get({ publicKey: { challenge: fromB64u(o.challenge), rpId: o.rpId, userVerification: 'required', timeout: 60000 } }); }
  catch (e) { throw friendly(e); }
  const r = cred.response;
  const out = await api.passkey({ action: 'login', token: o.token, id: cred.id, clientDataJSON: toB64u(r.clientDataJSON), authenticatorData: toB64u(r.authenticatorData), signature: toB64u(r.signature) });
  markPasskey(true);
  return out;
}

// ---- phone notifications (Web Push) ----
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}
export async function enablePush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were not allowed. Allow them in the phone settings for DRIS.');
  const { vapidPublicKey } = await api.me();
  const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(vapidPublicKey) });
  await api.pushSubscribe(sub.toJSON());
}
export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api.pushUnsubscribe(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
}
