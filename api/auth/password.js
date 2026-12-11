// POST /api/auth/password  { currentPassword, newPassword } -> changes the signed-in user's own password
import { sql, requireAuth, readBody, ok, badRequest, json, serverError, checkPassword, hashPassword } from '../_lib.js';

export default requireAuth(async (req, res, tokenUser) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
  try {
    const { currentPassword, newPassword } = await readBody(req);
    if (typeof currentPassword !== 'string' || !currentPassword) return badRequest(res, 'Enter your current password.');
    if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72)
      return badRequest(res, 'New password must be at least 8 characters.');
    const [user] = await sql`SELECT password_hash FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
    if (!user || !(await checkPassword(currentPassword, user.password_hash))) return badRequest(res, 'Current password is incorrect.');
    const hash = await hashPassword(newPassword);
    await sql`UPDATE users SET password_hash = ${hash} WHERE id = ${tokenUser.id}`;
    return ok(res, { changed: true });
  } catch (e) { return serverError(res, e); }
});
