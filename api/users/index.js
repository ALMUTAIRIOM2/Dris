import { sql, requireAuth, ok, created, json, badRequest, forbidden, serverError, readBody, hashPassword, LEVEL } from '../_lib.js';
import { canManageUsers } from '../../shared/users.js';

const DEFAULT_PASSWORD = 'dris2026';

export function createUsersHandler(db) {
  return async (req, res, tokenUser) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const [actor] = await db`SELECT id, username, role FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
      if (!canManageUsers(actor)) return forbidden(res);
      if (req.method === 'GET') {
        const rows = await db`SELECT id, username, name, role, department, badge, email, shift, status, asset_access FROM users ORDER BY role, name`;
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
          RETURNING id, username, name, role, department, badge, email, shift, status, asset_access`;
        return created(res, { user });
      }
      if (req.method === 'PATCH') {
        const input = await readBody(req);
        if (typeof input.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.id)) return badRequest(res, 'Invalid user.');
        const [target] = await db`SELECT id, name, role, department, badge, shift, status, asset_access FROM users WHERE id = ${input.id}`;
        if (!target) return json(res, 404, { error: 'User not found.' });
        const self = target.id === actor.id;
        if (input.resetPassword === true) {
          const hash = await hashPassword(DEFAULT_PASSWORD);
          await db`UPDATE users SET password_hash = ${hash} WHERE id = ${target.id}`;
          return ok(res, { reset: true });
        }
        const next = { ...target };
        for (const [key, max] of [['name', 120], ['department', 120], ['badge', 64], ['shift', 80]]) {
          if (input[key] === undefined) continue;
          if (typeof input[key] !== 'string' || input[key].trim().length > max) return badRequest(res, `Check the ${key} field.`);
          next[key] = input[key].trim();
        }
        if (!next.name || !next.department) return badRequest(res, 'Name and department are required.');
        if (input.role !== undefined && input.role !== target.role) {
          if (self) return forbidden(res, 'You cannot change your own role.');
          if (!Object.hasOwn(LEVEL, input.role)) return badRequest(res, 'Invalid role.');
          next.role = input.role;
        }
        if (input.status !== undefined && input.status !== target.status) {
          if (self) return forbidden(res, 'You cannot deactivate your own account.');
          if (!['Active', 'Inactive'].includes(input.status)) return badRequest(res, 'Invalid status.');
          next.status = input.status;
        }
        if (input.assetAccess !== undefined) {
          if (typeof input.assetAccess !== 'boolean') return badRequest(res, 'Invalid access setting.');
          next.asset_access = input.assetAccess;
        }
        const [user] = await db`UPDATE users SET name = ${next.name}, department = ${next.department}, badge = ${next.badge},
          shift = ${next.shift}, role = ${next.role}, status = ${next.status}, asset_access = ${next.asset_access} WHERE id = ${target.id}
          RETURNING id, username, name, role, department, badge, email, shift, status, asset_access`;
        return ok(res, { user });
      }
      res.setHeader('Allow', 'GET, POST, PATCH');
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      if (error.code === '23505') return json(res, 409, { error: 'This username is already in use.' });
      return serverError(res, error);
    }
  };
}
export default requireAuth(createUsersHandler(sql));
