import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { testDatabase } from './helpers.js';

process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
process.env.JWT_SECRET = 'isolated-test-secret-not-for-deployment';
const { createPasskeyHandler } = await import('../api/auth/passkey.js');
const { signToken, verifyToken } = await import('../api/_lib.js');
let db, sql, handler, user;
const RP = 'radvision.online';
const b64u = b => Buffer.from(b).toString('base64url');
const sha = d => crypto.createHash('sha256').update(d).digest();
const call = async (body, authUser) => {
  const out = { status: 0, body: null };
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, end(t) { out.body = JSON.parse(t); } };
  const headers = { host: RP }; if (authUser) headers.authorization = `Bearer ${signToken(authUser)}`;
  await handler({ method: 'POST', body, headers, url: '/api/auth/passkey' }, res);
  return out;
};
// A software authenticator standing in for Face ID.
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const authData = (count, flags = 0x05) => { const b = Buffer.alloc(37); sha(RP).copy(b); b[32] = flags; b.writeUInt32BE(count, 33); return b; };
const client = (type, challenge, origin = `https://${RP}`) => Buffer.from(JSON.stringify({ type, challenge, origin }));

before(async () => {
  ({ db, sql } = await testDatabase());
  handler = createPasskeyHandler(sql);
  user = { id: crypto.randomUUID(), username: 'tester', name: 'Tester', role: 'Technologist', department: 'Radiology' };
  await db.query('INSERT INTO users (id,username,name,password_hash,role,department) VALUES ($1,$2,$3,$4,$5,$6)', [user.id, user.username, user.name, 'x', user.role, user.department]);
});
after(async () => db.close());

test('passkey register then sign in; tampering, replay and wrong site are refused', async () => {
  assert.equal((await call({ action: 'register-options' })).status, 401);
  const reg = (await call({ action: 'register-options' }, user)).body;
  const credId = b64u(crypto.randomBytes(16));
  const registered = await call({ action: 'register', token: reg.token, id: credId, clientDataJSON: b64u(client('webauthn.create', reg.challenge)),
    authenticatorData: b64u(authData(0, 0x45)), publicKey: b64u(publicKey.export({ format: 'der', type: 'spki' })), alg: -7, device: 'iPhone' }, user);
  assert.equal(registered.status, 201);

  const login = async (count, mutate = x => x) => {
    const o = (await call({ action: 'login-options' })).body;
    const cd = client('webauthn.get', o.challenge), ad = authData(count);
    const sig = crypto.sign('sha256', Buffer.concat([ad, sha(cd)]), privateKey);
    return call(mutate({ action: 'login', token: o.token, id: credId, clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig) }));
  };
  const ok = await login(1);
  assert.equal(ok.status, 200); assert.equal(verifyToken(ok.body.token).id, user.id); assert.equal(ok.body.user.password_hash, undefined);
  assert.equal((await login(1)).status, 401, 'counter replay');
  assert.equal((await login(5, b => ({ ...b, signature: b64u(crypto.randomBytes(70)) }))).status, 401, 'bad signature');
  assert.equal((await login(6, b => ({ ...b, token: b.token.replace(/.$/, c => (c === 'A' ? 'B' : 'A')) }))).status, 400, 'forged challenge');
  const o = (await call({ action: 'login-options' })).body;
  const evil = client('webauthn.get', o.challenge, 'https://evil.example');
  assert.equal((await call({ action: 'login', token: o.token, id: credId, clientDataJSON: b64u(evil), authenticatorData: b64u(authData(9)), signature: b64u(crypto.sign('sha256', Buffer.concat([authData(9), sha(evil)]), privateKey)) })).status, 400, 'wrong origin');
  await db.query("UPDATE users SET status='Inactive' WHERE id=$1", [user.id]);
  assert.equal((await login(10)).status, 401, 'inactive account');
});
