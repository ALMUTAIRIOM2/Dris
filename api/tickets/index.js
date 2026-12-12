// ============================================================
// /api/tickets
//   GET  -> all tickets with comments (any authenticated user)
//   POST -> create a ticket (Supervisor and above only)
// ============================================================
import {
  sql, getUser, atLeast, ok, created, badRequest, unauthorized, forbidden,
  serverError, readBody, serializeTicket,
} from '../_lib.js';
import { canManageTickets } from '../../shared/users.js';
import { withAssetAccess } from '../_lib.js';
import { notifyRoles } from '../_push.js';

const MAX_PHOTOS = 6;
const validPhoto = (p) => typeof p === 'string' && p.length <= 1000000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p);

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return unauthorized(res);

  try {
    if (req.method === 'GET') {
      const photoId = new URL(req.url, 'http://x').searchParams.get('photo');
      if (photoId) {
        if (!/^[0-9a-f-]{36}$/i.test(photoId)) return badRequest(res, 'Invalid photo');
        const [photo] = await sql`SELECT data FROM ticket_photos WHERE id = ${photoId}`;
        if (!photo) return badRequest(res, 'Photo not found');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        return ok(res, { data: photo.data });
      }
      const photos = await sql`SELECT id, ticket_id FROM ticket_photos ORDER BY created_at ASC`;
      const photosByTicket = {};
      for (const p of photos) (photosByTicket[p.ticket_id] ||= []).push(p.id);
      const tickets = await sql`SELECT * FROM tickets ORDER BY created_at DESC`;
      const comments = await sql`SELECT * FROM ticket_comments ORDER BY created_at ASC`;
      const byTicket = {};
      for (const c of comments) {
        (byTicket[c.ticket_id] ||= []).push({
          by: c.author, text: c.body,
          at: c.created_at ? c.created_at.toISOString().slice(0, 16).replace('T', ' ') : '',
        });
      }
      return ok(res, { tickets: tickets.map((t) => serializeTicket({ ...t, comments: byTicket[t.id] || [], photos: photosByTicket[t.id] || [] })) });
    }

    if (req.method === 'POST') {
      // Only supervisors and above may raise tickets.
      if (!canManageTickets(await withAssetAccess(user)))
        return forbidden(res, 'Only supervisors can create maintenance tickets');

      const body = await readBody(req);
      if (body.ticketId) {
        // Add one photo to an existing ticket.
        if (!validPhoto(body.photo)) return badRequest(res, 'Photo must be a JPEG under 1 MB');
        const [{ n }] = await sql`SELECT count(*)::int AS n FROM ticket_photos WHERE ticket_id = ${body.ticketId}`;
        if (n >= MAX_PHOTOS) return badRequest(res, `A ticket can have up to ${MAX_PHOTOS} photos`);
        const [photo] = await sql`INSERT INTO ticket_photos (ticket_id, data, created_by)
          SELECT id, ${body.photo}, ${user.name} FROM tickets WHERE id = ${body.ticketId} RETURNING id`;
        if (!photo) return badRequest(res, 'Ticket not found');
        return created(res, { photo: photo.id });
      }
      const { equipId, problem, priority, description } = body;
      const newPhotos = Array.isArray(body.photos) ? body.photos : [];
      if (newPhotos.length > MAX_PHOTOS || !newPhotos.every(validPhoto)) return badRequest(res, `Up to ${MAX_PHOTOS} JPEG photos, each under 1 MB`);
      if (!equipId || !problem?.trim() || !description?.trim())
        return badRequest(res, 'Equipment, problem and description are required');

      // Generate the next MT-#### id.
      const last = await sql`SELECT id FROM tickets WHERE id LIKE 'MT-%' ORDER BY id DESC LIMIT 1`;
      const nextNum = last[0] ? parseInt(last[0].id.slice(3), 10) + 1 : 2211;
      const id = `MT-${nextNum}`;

      const rows = await sql`
        INSERT INTO tickets (id, equipment_id, problem, priority, status, description, created_by)
        VALUES (${id}, ${equipId}, ${problem}, ${priority || 'Medium'}, 'Open', ${description}, ${user.name})
        RETURNING *`;

      const photoIds = [];
      for (const p of newPhotos) photoIds.push((await sql`INSERT INTO ticket_photos (ticket_id, data, created_by) VALUES (${id}, ${p}, ${user.name}) RETURNING id`)[0].id);

      const eq = (await sql`SELECT name FROM equipment WHERE id = ${equipId}`)[0];
      await sql`INSERT INTO activity (who, what, kind)
        VALUES (${user.name}, ${'raised ' + id + ' for ' + (eq?.name || equipId) + '.'}, 'ticket')`;

      await notifyRoles(sql, ['Supervisor', 'Manager', 'Operations'], { title: `New ticket ${id}`, body: `${eq?.name || equipId}: ${problem.trim().slice(0, 120)}` }, user.id);
      return created(res, { ticket: serializeTicket({ ...rows[0], comments: [], photos: photoIds }) });
    }

    return badRequest(res, 'Unsupported method');
  } catch (e) { return serverError(res, e); }
}
