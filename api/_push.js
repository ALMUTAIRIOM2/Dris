// Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) with Node's crypto only.
// The VAPID key pair is derived from JWT_SECRET, so no extra secret has to be configured.
import crypto from 'node:crypto';

const b64u = buf => Buffer.from(buf).toString('base64url');
let vapid;
function vapidKeys() {
  if (vapid) return vapid;
  const d = crypto.hkdfSync('sha256', Buffer.from(process.env.JWT_SECRET || 'dev'), Buffer.from('dris-vapid'), Buffer.from('p256 key'), 32);
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(d));
  const pub = ecdh.getPublicKey();
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
  return (vapid = { key, publicKey: b64u(pub) });
}
export const vapidPublicKey = () => vapidKeys().publicKey;

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// Encrypt a payload for one subscription (single aes128gcm record).
export function encryptPayload(payload, p256dh, authSecret) {
  const uaPublic = Buffer.from(p256dh, 'base64url'), auth = Buffer.from(authSecret, 'base64url');
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey(), shared = ecdh.computeSecret(uaPublic);
  const ikm = hmac(hmac(auth, shared), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const salt = crypto.randomBytes(16), prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21); salt.copy(header); header.writeUInt32BE(4096, 16); header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

function vapidAuth(endpoint) {
  const { key, publicKey } = vapidKeys();
  const enc = o => b64u(JSON.stringify(o));
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://radvision.online' })}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64u(sig)}, k=${publicKey}`;
}

async function sendOne(db, sub, payload) {
  try {
    const res = await fetch(sub.endpoint, {
      method: 'POST', signal: AbortSignal.timeout(4000),
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal', Authorization: vapidAuth(sub.endpoint) },
      body: encryptPayload(JSON.stringify(payload), sub.p256dh, sub.auth),
    });
    if (res.status === 404 || res.status === 410) await db`DELETE FROM push_subscriptions WHERE endpoint = ${sub.endpoint}`;
  } catch (e) { console.error('push failed', e.message); }
}

// Notify users by id. Never throws: a failed push must not fail the request that triggered it.
export async function notifyUsers(db, userIds, payload) {
  try {
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!ids.length) return;
    const subs = await db`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ANY(${ids})`;
    await Promise.allSettled(subs.map(s => sendOne(db, s, { url: '/', ...payload })));
  } catch (e) { console.error('notify failed', e.message); }
}
export async function notifyRoles(db, roles, payload, exceptId) {
  try {
    const rows = await db`SELECT id FROM users WHERE role = ANY(${roles}) AND status = 'Active'`;
    await notifyUsers(db, rows.map(r => r.id).filter(id => id !== exceptId), payload);
  } catch (e) { console.error('notify failed', e.message); }
}
