// GET /api/auth/me -> current user (validates the token; profile read fresh from the database)
import { sql, requireAuth, ok, unauthorized, serverError } from '../_lib.js';

export default requireAuth(async (req, res, tokenUser) => {
  try {
    const [user] = await sql`SELECT id, username, name, role, department, badge, email, shift FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
    return user ? ok(res, { user }) : unauthorized(res);
  } catch (e) { return serverError(res, e); }
});
