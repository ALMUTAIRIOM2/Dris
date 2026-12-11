import { sql, requireAuth, readBody, ok, created, json, badRequest, forbidden, serverError } from './_lib.js';
import { isReviewer, isGlobalReviewer, canSubmitLeave, hasLeaveAccess, LEAVE_EXCLUDED, slotOf, validateLeave, validDate, isUuid } from '../shared/leave.js';

export function createLeaveHandler(db) {
  return async (req, res, tokenUser) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      // Resolve current access from the database, not potentially stale JWT claims.
      const [user] = await db`SELECT id, username, name, role, department FROM users WHERE id = ${tokenUser.id} AND status = 'Active'`;
      if (!user) return forbidden(res, 'Your account is not active.');
      if (!hasLeaveAccess(user)) return forbidden(res, 'Leave management is not available for this account.');
      const global = isGlobalReviewer(user);
      const deptReview = false;
      if (req.method === 'GET') {
        const url = new URL(req.url, 'http://localhost');
        if (url.searchParams.get('view') === 'slots') {
          const booked = await db`SELECT type, slot_no FROM department_leave_requests WHERE status = 'Approved' AND slot_no IS NOT NULL`;
          return ok(res, { booked });
        }
        if (url.searchParams.get('view') === 'calendar') {
          const from = url.searchParams.get('from'), to = url.searchParams.get('to');
          if (!validDate(from) || !validDate(to) || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 366)
            return badRequest(res, 'Select a calendar range of up to one year.');
          // Team calendar intentionally exposes only names and absence dates.
          const entries = await db`
            SELECT l.id, l.user_id, u.name, u.department, l.start_date::text, l.end_date::text
            FROM department_leave_requests l JOIN users u ON u.id = l.user_id
            WHERE l.status = 'Approved' AND NOT (lower(u.username) = ANY(${LEAVE_EXCLUDED})) AND l.start_date <= ${to}::date AND l.end_date >= ${from}::date
              AND (${global} OR u.id = ${user.id} OR (${Boolean(user.department?.trim())} AND u.department = ${user.department}))
            ORDER BY l.start_date, u.name`;
          return ok(res, { entries });
        }
        const requests = await db`
          SELECT l.id, l.user_id, u.name, u.department, l.type, l.slot_no, l.start_date::text, l.end_date::text,
            (l.end_date - l.start_date + 1) AS days, l.reason, l.status, l.review_note,
            l.created_at, l.reviewed_at, l.cancelled_at, r.name AS reviewer_name
          FROM department_leave_requests l JOIN users u ON u.id = l.user_id LEFT JOIN users r ON r.id = l.reviewer_id
          WHERE NOT (lower(u.username) = ANY(${LEAVE_EXCLUDED})) AND (l.user_id = ${user.id} OR ${global} OR (${deptReview} AND u.department = ${user.department}))
          ORDER BY l.created_at DESC`;
        return ok(res, { requests });
      }
      if (req.method === 'POST') {
        if (!canSubmitLeave(user)) return forbidden(res, 'Only staff can submit leave requests.');
        const input = await readBody(req);
        if (input && input.reason == null) input.reason = '';
        const error = validateLeave(input);
        if (error) return badRequest(res, error);
        const [startDate, endDate] = slotOf(input.type, input.slot);
        const [taken] = await db`SELECT 1 FROM department_leave_requests WHERE type = ${input.type} AND slot_no = ${input.slot} AND status = 'Approved'`;
        if (taken) return json(res, 409, { error: 'This slot is already booked.' });
        const [request] = await db`
          INSERT INTO department_leave_requests (user_id, type, slot_no, start_date, end_date, reason)
          VALUES (${user.id}, ${input.type}, ${input.slot}, ${startDate}::date, ${endDate}::date, ${input.reason.trim()})
          RETURNING id, status`;
        return created(res, { request });
      }
      if (req.method === 'PATCH') {
        const input = await readBody(req);
        if (!isUuid(input.id)) return badRequest(res, 'Invalid request ID.');
        if (!['approve', 'reject', 'cancel'].includes(input.action)) return badRequest(res, 'Invalid action.');
        if (typeof input.note !== 'string' || input.note.length > 2000) return badRequest(res, 'Review notes must be at most 2,000 characters.');
        if (input.action === 'reject' && !input.note.trim()) return badRequest(res, 'Enter a reason for rejection.');
        let rows;
        if (input.action === 'cancel') {
          rows = await db`UPDATE department_leave_requests SET status = 'Cancelled', cancelled_at = now()
            WHERE id = ${input.id} AND user_id = ${user.id} AND status = 'Pending' RETURNING id, status`;
        } else {
          if (!isReviewer(user)) return forbidden(res);
          const status = input.action === 'approve' ? 'Approved' : 'Rejected';
          // Authorization and Pending state checked in the UPDATE to prevent races.
          rows = await db`UPDATE department_leave_requests l SET status = ${status}, reviewer_id = ${user.id},
            review_note = ${input.note.trim()}, reviewed_at = now()
            FROM users u WHERE l.user_id = u.id AND l.id = ${input.id} AND l.status = 'Pending'
              AND l.user_id <> ${user.id} AND NOT (lower(u.username) = ANY(${LEAVE_EXCLUDED}))
            RETURNING l.id, l.status`;
        }
        if (!rows.length) return json(res, 409, { error: 'This request is no longer pending or is outside your permissions. Refresh the list.' });
        return ok(res, { request: rows[0] });
      }
      res.setHeader('Allow', 'GET, POST, PATCH');
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      if (error.code === '23505') return json(res, 409, { error: 'This slot is already booked.' });
      if (error.code === '23P01') return json(res, 409, { error: 'You already have a pending or approved request overlapping these dates.' });
      return serverError(res, error);
    }
  };
}
export default requireAuth(createLeaveHandler(sql));
