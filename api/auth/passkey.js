// POST /api/auth/passkey  Face ID / fingerprint sign-in with WebAuthn passkeys (no extra libraries).
//   { action:'login-options' }                          -> challenge for sign-in (public)
//   { action:'login', token, id, clientDataJSON, authenticatorData, signature } -> { token, user }
//   { action:'register-options' }                       -> challenge to add a passkey (signed in)
//   { action:'register', token, id, clientDataJSON, authenticatorData, publicKey, alg, device }
//   { action:'list' } / { action:'remove', id }          -> manage own passkeys (signed in)
import crypto from 'node:crypto';
import { sql, getUser, signToken, ok, created, badRequest, unauthorized, serverError, readBody } from '../_lib.js';

const SECRET = process.env.JWT_SECRET || 'dev';
const b64 = s => Buffer.from(String(s || ''), 'base64url');
const sha = d => crypto.createHash('sha256').update(d).digest();
const rpOf = req => String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().split(':')[0];

// Stateless challenge: signed with the server secret and valid for 5 minutes.
function issue(purpose, subject = '') {
  const challenge = crypto.randomBytes(32).toString('base64url'), exp = Date.now() + 5 * 60 * 1000;
  const mac = crypto.createHmac('sha256', SECRET).update(`${purpose}|${subject}|${challenge}|${exp}`).digest('base64url');
  return { challenge, token: `${challenge}.${exp}.${mac}` };
}
function check(token, purpose, subject = '') {
  const [challenge, exp, mac] = String(token || '').split('.');
  if (!challenge || !exp || !mac || Number(exp) < Date.now()) return null;
  const good = crypto.createHmac('sha256', SECRET).update(`${purpose}|${subject}|${challenge}|${exp}`).digest();
  const given = b64(mac);
  return given.length === good.length && crypto.timingSafeEqual(given, good) ? challenge : null;
}
// Validates clientDataJSON and authenticatorData; returns the parsed authenticatorData or an error string.
function verifyClient(req, body, type, challenge) {
  const rpId = rpOf(req);
  let client; try { client = JSON.parse(b64(body.clientDataJSON).toString('utf8')); } catch { return 'Invalid response'; }
  if (client.type !== type || client.challenge !== challenge || client.origin !== `https://${rpId}`) return 'This request is not valid for this site';
  const auth = b64(body.authenticatorData);
  if (auth.length < 37 || !auth.subarray(0, 32).equals(sha(rpId))) return 'This passkey belongs to another site';
  const flags = auth[32];
  if (!(flags & 1) || !(flags & 4)) return 'Face ID or fingerprint confirmation is required';
  return { auth, signCount: auth.readUInt32BE(33) };
}

export const createPasskeyHandler = (sql) => async function handler(req, res) {
  if (req.method !== 'POST') return badRequest(res, 'Use POST');
  try {
    const body = await readBody(req);
    if (body.action === 'login-options') return ok(res, { ...issue('login'), rpId: rpOf(req) });
    if (body.action === 'login') {
      const challenge = check(body.token, 'login');
      if (!challenge) return badRequest(res, 'Sign-in expired. Try again.');
      const v = verifyClient(req, body, 'webauthn.get', challenge);
      if (typeof v === 'string') return badRequest(res, v);
      const [pk] = await sql`SELECT p.*, u.status FROM user_passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ${String(body.id || '')}`;
      if (!pk || pk.status !== 'Active') return unauthorized(res);
      const key = crypto.createPublicKey({ key: b64(pk.public_key), format: 'der', type: 'spki' });
      const signed = Buffer.concat([v.auth, sha(b64(body.clientDataJSON))]);
      if (!crypto.verify('sha256', signed, key, b64(body.signature))) return unauthorized(res);
      if (v.signCount && pk.sign_count && v.signCount <= Number(pk.sign_count)) return unauthorized(res);
      await sql`UPDATE user_passkeys SET sign_count = ${v.signCount}, last_used_at = now() WHERE id = ${pk.id}`;
      const [user] = await sql`SELECT * FROM users WHERE id = ${pk.user_id} AND status = 'Active'`;
      if (!user) return unauthorized(res);
      const { password_hash, ...safe } = user;
      return ok(res, { token: signToken(user), user: safe });
    }

    const user = getUser(req);
    if (!user) return unauthorized(res);
    if (body.action === 'register-options') {
      const existing = await sql`SELECT id FROM user_passkeys WHERE user_id = ${user.id}`;
      return ok(res, { ...issue('register', user.id), rpId: rpOf(req), user: { id: user.id, name: user.username, displayName: user.name }, exclude: existing.map(r => r.id) });
    }
    if (body.action === 'register') {
      const challenge = check(body.token, 'register', user.id);
      if (!challenge) return badRequest(res, 'Setup expired. Try again.');
      const v = verifyClient(req, body, 'webauthn.create', challenge);
      if (typeof v === 'string') return badRequest(res, v);
      if (![-7, -257].includes(Number(body.alg))) return badRequest(res, 'This device uses an unsupported key type');
      try { crypto.createPublicKey({ key: b64(body.publicKey), format: 'der', type: 'spki' }); } catch { return badRequest(res, 'Invalid passkey'); }
      if (!body.id || String(body.id).length > 1024) return badRequest(res, 'Invalid passkey');
      await sql`INSERT INTO user_passkeys (id, user_id, public_key, alg, sign_count, device)
        VALUES (${String(body.id)}, ${user.id}, ${String(body.publicKey)}, ${Number(body.alg)}, ${v.signCount}, ${String(body.device || '').slice(0, 80)})
        ON CONFLICT (id) DO NOTHING`;
      return created(res, { ok: true });
    }
    if (body.action === 'list') {
      const passkeys = await sql`SELECT id, device, created_at, last_used_at FROM user_passkeys WHERE user_id = ${user.id} ORDER BY created_at`;
      return ok(res, { passkeys });
    }
    if (body.action === 'remove') {
      await sql`DELETE FROM user_passkeys WHERE id = ${String(body.id || '')} AND user_id = ${user.id}`;
      return ok(res, { ok: true });
    }
    return badRequest(res, 'Unknown action');
  } catch (e) { return serverError(res, e); }
};
export default createPasskeyHandler(sql);
