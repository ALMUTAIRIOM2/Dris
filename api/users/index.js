import { sql, requireAuth, ok, created, json, badRequest, forbidden, serverError, readBody, hashPassword, LEVEL } from '../_lib.js';

export function createUsersHandler(db) {
  return async (req, res, tokenUser) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const [actor] = await db`SELECT role FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
      if (!actor || LEVEL[actor.role] < LEVEL.Manager) return forbidden(res);
      if (req.method === 'GET') {
        const rows = await db`SELECT id, username, name, role, department, badge, email, shift, status FROM users ORDER BY role, name`;
        return ok(res, { users: rows });
      }
      if (req.method === 'POST') {
        const input = await readBody(req);
        const fields = ['name', 'username', 'password', 'role', 'department', 'badge', 'email', 'shift'];
        if (fields.some(key => typeof input[key] !== 'string')) return badRequest(res, 'Complete all required fields.');
        const name = input.name.trim(), username = input.username.trim().toLowerCase(), department = input.department.trim();
        if (!name || name.length > 120 || !department || department.length > 120) return badRequest(res, 'Name and department are required (maximum 120 characters).');
        if (!/^[a-z0-9._-]{3,64}$/.test(username)) return badRequest(res, 'Username must be 3–64 letters, numbers, dots, underscores or hyphens.');
        if (input.password.length < 12 || Buffer.byteLength(input.password, 'utf8') > 72) return badRequest(res, 'Use a password of at least 12 characters and at most 72 UTF-8 bytes.');
        if (!Object.hasOwn(LEVEL, input.role) || LEVEL[input.role] > LEVEL[actor.role]) return forbidden(res, 'You cannot assign this role.');
        if (input.badge.length > 64 || input.shift.length > 80 || input.email.length > 254 || (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))) return badRequest(res, 'Check the badge, shift and email fields.');
        const passwordHash = await hashPassword(input.password);
        const [user] = await db`INSERT INTO users (name, username, password_hash, role, department, badge, email, shift)
          VALUES (${name}, ${username}, ${passwordHash}, ${input.role}, ${department}, ${input.badge.trim()}, ${input.email.trim()}, ${input.shift.trim()})
          RETURNING id, username, name, role, department, badge, email, shift, status`;
        return created(res, { user });
      }
      res.setHeader('Allow', 'GET, POST');
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      if (error.code === '23505') return json(res, 409, { error: 'This username is already in use.' });
      return serverError(res, error);
    }
  };
}
export default requireAuth(createUsersHandler(sql), 'Manager');
