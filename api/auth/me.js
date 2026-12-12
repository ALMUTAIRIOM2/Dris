// GET    /api/auth/me -> current user (validates the token; profile read fresh from the database) + push key
// POST   /api/auth/me { subscription } -> turn on phone notifications for this device
// DELETE /api/auth/me { endpoint }     -> turn them off
import { sql, requireAuth, ok, badRequest, unauthorized, serverError, readBody } from '../_lib.js';
import { vapidPublicKey } from '../_push.js';

export default requireAuth(async (req, res, tokenUser) => {
  try {
    if (req.method === 'POST') {
      const { subscription: s } = await readBody(req);
      const endpoint = s?.endpoint, p256dh = s?.keys?.p256dh, auth = s?.keys?.auth;
      if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) return badRequest(res, 'Invalid subscription');
      await sql`INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (${endpoint}, ${tokenUser.id}, ${p256dh}, ${auth})
        ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`;
      return ok(res, { ok: true });
    }
    if (req.method === 'DELETE') {
      const { endpoint } = await readBody(req);
      await sql`DELETE FROM push_subscriptions WHERE endpoint = ${String(endpoint || '')} AND user_id = ${tokenUser.id}`;
      return ok(res, { ok: true });
    }
    const [user] = await sql`SELECT id, username, name, role, department, badge, email, shift, asset_access FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
    return user ? ok(res, { user, vapidPublicKey: vapidPublicKey() }) : unauthorized(res);
  } catch (e) { return serverError(res, e); }
});
