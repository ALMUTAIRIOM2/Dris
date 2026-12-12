import { sql, requireAuth, readBody, ok, created, json, badRequest, forbidden, serverError } from './_lib.js';
import { notifyUsers, notifyRoles } from './_push.js';
import { REVIEW_ROLES, isReviewer, isGlobalReviewer, canSubmitLeave, hasLeaveAccess, LEAVE_EXCLUDED, slotOf, validateLeave, validDate, isUuid } from '../shared/leave.js';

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
        if (url.searchParams.get('view') === 'swaps') {
          const swaps = await db`
            SELECT s.id, s.status, s.give_half, s.take_half, s.review_note, s.created_at, s.updated_at, s.requester_id, s.partner_id,
              ru.name AS requester_name, pu.name AS partner_name,
              rr.slot_no AS requester_slot, rr.start_date::text AS requester_start, pr.slot_no AS partner_slot, pr.start_date::text AS partner_start
            FROM leave_swaps s JOIN users ru ON ru.id = s.requester_id JOIN users pu ON pu.id = s.partner_id
              JOIN department_leave_requests rr ON rr.id = s.requester_request_id JOIN department_leave_requests pr ON pr.id = s.partner_request_id
            WHERE ${global} OR s.requester_id = ${user.id} OR s.partner_id = ${user.id}
            ORDER BY s.created_at DESC`;
          return ok(res, { swaps });
        }
        if (url.searchParams.get('view') === 'partners') {
          // Other employees' full, approved Long Vacations that can be swapped (names and dates only).
          const partners = await db`
            SELECT l.id, u.name, l.slot_no, l.start_date::text, l.end_date::text
            FROM department_leave_requests l JOIN users u ON u.id = l.user_id
            WHERE l.type = 'Long Vacation' AND l.status = 'Approved' AND l.half IS NULL AND l.user_id <> ${user.id} AND u.status = 'Active'
              AND NOT EXISTS (SELECT 1 FROM leave_swaps s WHERE s.status IN ('Pending Partner','Pending Supervisor') AND l.id IN (s.requester_request_id, s.partner_request_id))
            ORDER BY l.start_date`;
          return ok(res, { partners });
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
          SELECT l.id, l.user_id, u.name, u.department, l.type, l.slot_no, l.half, l.start_date::text, l.end_date::text,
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
        if (input && input.swap) {
          const { myRequestId, partnerRequestId, giveHalf, takeHalf } = input.swap;
          if (!isUuid(myRequestId) || !isUuid(partnerRequestId) || ![1, 2].includes(giveHalf) || ![1, 2].includes(takeHalf))
            return badRequest(res, 'Select your two weeks, a colleague and their two weeks.');
          const rows = await db`
            SELECT l.id, l.user_id FROM department_leave_requests l JOIN users u ON u.id = l.user_id
            WHERE l.id IN (${myRequestId}, ${partnerRequestId}) AND l.type = 'Long Vacation' AND l.status = 'Approved' AND l.half IS NULL AND u.status = 'Active'
              AND NOT EXISTS (SELECT 1 FROM leave_swaps s WHERE s.status IN ('Pending Partner','Pending Supervisor') AND l.id IN (s.requester_request_id, s.partner_request_id))`;
          const mine = rows.find(x => x.id === myRequestId && x.user_id === user.id);
          const theirs = rows.find(x => x.id === partnerRequestId && x.user_id !== user.id);
          if (!mine || !theirs) return json(res, 409, { error: 'Both Long Vacations must be approved, full and not already in a swap.' });
          const [swap] = await db`
            INSERT INTO leave_swaps (requester_id, partner_id, requester_request_id, partner_request_id, give_half, take_half)
            VALUES (${user.id}, ${theirs.user_id}, ${myRequestId}, ${partnerRequestId}, ${giveHalf}, ${takeHalf}) RETURNING id, status`;
          await notifyUsers(db, [theirs.user_id], { title: 'Vacation swap request', body: `${user.name} wants to swap two weeks of Long Vacation with you.` });
          return created(res, { swap });
        }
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
        await notifyRoles(db, REVIEW_ROLES, { title: 'New leave request', body: `${user.name} requested a ${input.type} (slot ${input.slot}).` }, user.id);
        return created(res, { request });
      }
      if (req.method === 'PATCH') {
        const input = await readBody(req);
        if (input && input.swapId !== undefined) {
          if (!isUuid(input.swapId)) return badRequest(res, 'Invalid swap.');
          const action = input.action, note = typeof input.note === 'string' ? input.note.trim().slice(0, 2000) : '';
          let rows;
          if (action === 'accept' || action === 'decline') {
            rows = await db`UPDATE leave_swaps SET status = ${action === 'accept' ? 'Pending Supervisor' : 'Declined'}, updated_at = now()
              WHERE id = ${input.swapId} AND partner_id = ${user.id} AND status = 'Pending Partner' RETURNING id, status`;
          } else if (action === 'cancel') {
            rows = await db`UPDATE leave_swaps SET status = 'Cancelled', updated_at = now()
              WHERE id = ${input.swapId} AND requester_id = ${user.id} AND status IN ('Pending Partner','Pending Supervisor') RETURNING id, status`;
          } else if (action === 'reject') {
            if (!isReviewer(user)) return forbidden(res);
            rows = await db`UPDATE leave_swaps SET status = 'Rejected', reviewer_id = ${user.id}, review_note = ${note}, updated_at = now()
              WHERE id = ${input.swapId} AND status = 'Pending Supervisor' AND ${user.id} NOT IN (requester_id, partner_id) RETURNING id, status`;
          } else if (action === 'approve') {
            if (!isReviewer(user)) return forbidden(res);
            // One atomic statement: approve the swap, split both Long Vacations into halves and give each person the other's half.
            const [result] = await db`
              WITH sw AS (
                UPDATE leave_swaps s SET status = 'Approved', reviewer_id = ${user.id}, review_note = ${note}, updated_at = now()
                WHERE s.id = ${input.swapId} AND s.status = 'Pending Supervisor' AND ${user.id} NOT IN (s.requester_id, s.partner_id)
                  AND EXISTS (SELECT 1 FROM department_leave_requests a WHERE a.id = s.requester_request_id AND a.user_id = s.requester_id AND a.status = 'Approved' AND a.half IS NULL)
                  AND EXISTS (SELECT 1 FROM department_leave_requests b WHERE b.id = s.partner_request_id AND b.user_id = s.partner_id AND b.status = 'Approved' AND b.half IS NULL)
                RETURNING s.*),
              a AS (SELECT l.* FROM department_leave_requests l JOIN sw ON l.id = sw.requester_request_id),
              b AS (SELECT l.* FROM department_leave_requests l JOIN sw ON l.id = sw.partner_request_id),
              ua AS (UPDATE department_leave_requests l SET half = 3 - sw.give_half,
                  start_date = a.start_date + (CASE WHEN sw.give_half = 1 THEN 14 ELSE 0 END), end_date = a.start_date + (CASE WHEN sw.give_half = 1 THEN 27 ELSE 13 END)
                FROM sw, a WHERE l.id = a.id RETURNING l.id),
              ub AS (UPDATE department_leave_requests l SET half = 3 - sw.take_half,
                  start_date = b.start_date + (CASE WHEN sw.take_half = 1 THEN 14 ELSE 0 END), end_date = b.start_date + (CASE WHEN sw.take_half = 1 THEN 27 ELSE 13 END)
                FROM sw, b WHERE l.id = b.id RETURNING l.id),
              ia AS (INSERT INTO department_leave_requests (user_id, type, slot_no, half, start_date, end_date, reason, status, reviewer_id, reviewed_at)
                SELECT a.user_id, 'Long Vacation', b.slot_no, sw.take_half, b.start_date + (sw.take_half - 1) * 14, b.start_date + (sw.take_half - 1) * 14 + 13,
                  'Swap with ' || (SELECT name FROM users WHERE id = b.user_id), 'Approved', ${user.id}, now() FROM sw, a, b RETURNING id),
              ib AS (INSERT INTO department_leave_requests (user_id, type, slot_no, half, start_date, end_date, reason, status, reviewer_id, reviewed_at)
                SELECT b.user_id, 'Long Vacation', a.slot_no, sw.give_half, a.start_date + (sw.give_half - 1) * 14, a.start_date + (sw.give_half - 1) * 14 + 13,
                  'Swap with ' || (SELECT name FROM users WHERE id = a.user_id), 'Approved', ${user.id}, now() FROM sw, a, b RETURNING id)
              SELECT (SELECT count(*) FROM sw)::int AS approved, (SELECT count(*) FROM ua)::int + (SELECT count(*) FROM ub)::int + (SELECT count(*) FROM ia)::int + (SELECT count(*) FROM ib)::int AS changed`;
            rows = result.approved === 1 && result.changed === 4 ? [{ id: input.swapId, status: 'Approved' }] : [];
          } else return badRequest(res, 'Invalid action.');
          if (!rows.length) return json(res, 409, { error: 'This swap is no longer pending, the vacations changed, or it is outside your permissions. Refresh the list.' });
          const [s] = await db`SELECT requester_id, partner_id FROM leave_swaps WHERE id = ${input.swapId}`;
          if (action === 'accept') await notifyRoles(db, REVIEW_ROLES, { title: 'Vacation swap to approve', body: `${user.name} accepted a Long Vacation swap. It needs your approval.` });
          else if (action === 'decline') await notifyUsers(db, [s.requester_id], { title: 'Swap declined', body: `${user.name} declined your vacation swap.` });
          else if (action === 'approve' || action === 'reject') await notifyUsers(db, [s.requester_id, s.partner_id], { title: `Vacation swap ${action === 'approve' ? 'approved' : 'rejected'}`, body: action === 'approve' ? 'Your vacation dates have been updated.' : 'The supervisor rejected the swap.' });
          return ok(res, { swap: rows[0] });
        }
        if (!isUuid(input.id)) return badRequest(res, 'Invalid request ID.');
        if (!['approve', 'reject', 'cancel', 'revoke'].includes(input.action)) return badRequest(res, 'Invalid action.');
        if (typeof input.note !== 'string' || input.note.length > 2000) return badRequest(res, 'Review notes must be at most 2,000 characters.');
        if (input.action === 'reject' && !input.note.trim()) return badRequest(res, 'Enter a reason for rejection.');
        let rows;
        if (input.action === 'cancel') {
          rows = await db`UPDATE department_leave_requests SET status = 'Cancelled', cancelled_at = now()
            WHERE id = ${input.id} AND user_id = ${user.id} AND status = 'Pending' RETURNING id, status`;
        } else if (input.action === 'revoke') {
          // Undo an approval: the request goes back to Pending (slot freed) and can be decided again.
          // Same reviewers as approval; not while the vacation is part of an open swap.
          if (!isReviewer(user)) return forbidden(res);
          rows = await db`UPDATE department_leave_requests l SET status = 'Pending', reviewer_id = NULL, review_note = '', reviewed_at = NULL
            FROM users u WHERE l.user_id = u.id AND l.id = ${input.id} AND l.status = 'Approved'
              AND l.user_id <> ${user.id} AND NOT (lower(u.username) = ANY(${LEAVE_EXCLUDED}))
              AND NOT EXISTS (SELECT 1 FROM leave_swaps s WHERE s.status IN ('Pending Partner','Pending Supervisor') AND l.id IN (s.requester_request_id, s.partner_request_id))
            RETURNING l.id, l.status, l.user_id`;
          if (!rows.length) return json(res, 409, { error: 'This leave is no longer approved, is part of a pending swap, or is outside your permissions. Refresh the list.' });
          await notifyUsers(db, [rows[0].user_id], { title: 'Leave approval withdrawn', body: `Your approved leave is back under review${input.note.trim() ? `: ${input.note.trim().slice(0, 120)}` : '.'}` });
        } else {
          if (!isReviewer(user)) return forbidden(res);
          const status = input.action === 'approve' ? 'Approved' : 'Rejected';
          // Authorization and Pending state checked in the UPDATE to prevent races.
          rows = await db`UPDATE department_leave_requests l SET status = ${status}, reviewer_id = ${user.id},
            review_note = ${input.note.trim()}, reviewed_at = now()
            FROM users u WHERE l.user_id = u.id AND l.id = ${input.id} AND l.status = 'Pending'
              AND l.user_id <> ${user.id} AND NOT (lower(u.username) = ANY(${LEAVE_EXCLUDED}))
            RETURNING l.id, l.status, l.user_id`;
          if (rows.length) await notifyUsers(db, [rows[0].user_id], { title: `Leave ${status.toLowerCase()}`, body: `Your leave request was ${status.toLowerCase()}${input.note.trim() ? `: ${input.note.trim().slice(0, 120)}` : '.'}` });
        }
        if (!rows.length) return json(res, 409, { error: 'This request is no longer pending or is outside your permissions. Refresh the list.' });
        return ok(res, { request: { id: rows[0].id, status: rows[0].status } });
      }
      res.setHeader('Allow', 'GET, POST, PATCH');
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      if (error.code === '23505' || error.constraint === 'leave_slot_one_approved') return json(res, 409, { error: 'This slot is already booked.' });
      if (error.constraint === 'leave_swaps_one_open' || error.constraint === 'leave_swaps_one_open_partner') return json(res, 409, { error: 'One of these vacations already has a pending swap.' });
      if (error.code === '23P01') return json(res, 409, { error: 'You already have a pending or approved request overlapping these dates.' });
      return serverError(res, error);
    }
  };
}
export default requireAuth(createLeaveHandler(sql));
