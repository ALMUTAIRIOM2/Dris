// GET   /api/equipment -> all equipment (any authenticated user)
// PATCH /api/equipment -> { id, location } move an asset (supervisors and above, plus named admins)
// POST  /api/equipment -> { code } an NFC tag was scanned: which machine, plus a short-lived scan proof
import { sql, requireAuth, ok, badRequest, forbidden, notFound, readBody, serverError, serializeEquip, signScan } from '../_lib.js';
import { canManageUsers } from '../../shared/users.js';

export default requireAuth(async (req, res, user) => {
  try {
    if (req.method === 'POST') {
      const { code } = await readBody(req);
      const c = typeof code === 'string' ? code.trim() : '';
      if (!c || c.length > 64) return badRequest(res, 'This tag is not recognised');
      const [row] = await sql`SELECT id FROM equipment WHERE tag_code = ${c}`;
      if (!row) return notFound(res, 'This tag is not linked to any equipment');
      return ok(res, { equipId: row.id, scanToken: signScan(user, row.id) });
    }
    if (req.method === 'PATCH') {
      if (!canManageUsers(user)) return forbidden(res, 'Only supervisors can move equipment');
      const { id, location } = await readBody(req);
      const loc = typeof location === 'string' ? location.trim() : '';
      if (!id || !loc || loc.length > 120) return badRequest(res, 'Choose a location (up to 120 characters)');
      const [row] = await sql`UPDATE equipment SET department = ${loc} WHERE id = ${id} RETURNING name`;
      if (!row) return notFound(res, 'Equipment not found');
      await sql`INSERT INTO activity (who, what, kind) VALUES (${user.name}, ${'moved ' + row.name + ' to ' + loc + '.'}, 'equipment')`;
      return ok(res, { id, location: loc });
    }
    const rows = await sql`
      SELECT e.*, u.name AS current_user_name
      FROM equipment e
      LEFT JOIN users u ON u.id = e.current_user_id
      ORDER BY e.kind DESC, e.id ASC`;
    return ok(res, { equipment: rows.map(serializeEquip) });
  } catch (e) { return serverError(res, e); }
});
