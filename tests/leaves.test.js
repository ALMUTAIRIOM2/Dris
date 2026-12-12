import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { testDatabase, invoke } from './helpers.js';
import { calendarDays, validateLeave } from '../shared/leave.js';

// Isolated test database only. These accounts are never deployed or seeded.
process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
process.env.JWT_SECRET = 'isolated-test-secret-not-for-deployment';
const { createLeaveHandler, default: authenticatedLeaves } = await import('../api/leaves.js');
const { createUsersHandler } = await import('../api/users/index.js');
let db, sql, migrate, leaves, users, staff, peer, supervisor, otherSupervisor, manager, otherStaff;
const request = (overrides = {}) => ({ type: 'Long Vacation', slot: 1, reason: 'Private request note', ...overrides });
const submit = async (user = staff, overrides) => invoke(leaves, user, 'POST', request(overrides));
const decide = (user, id, action, note = '') => invoke(leaves, user, 'PATCH', { id, action, note });
before(async () => {
  ({ db, sql, migrate } = await testDatabase());
  leaves = createLeaveHandler(sql); users = createUsersHandler(sql);
});
after(async () => db.close());
beforeEach(async () => {
  await db.exec('TRUNCATE users CASCADE');
  const account = async (role, department) => {
    const id = randomUUID();
    await db.query('INSERT INTO users (id,username,name,password_hash,role,department) VALUES ($1,$2,$3,$4,$5,$6)', [id, id, `Test ${role}`, 'unused-test-hash', role, department]);
    return { id, role, department };
  };
  staff = await account('Technologist', 'X-Ray'); peer = await account('Technologist', 'X-Ray');
  supervisor = await account('Supervisor', 'X-Ray'); otherSupervisor = await account('Supervisor', 'MRI');
  manager = await account('Manager', ''); otherStaff = await account('Technologist', 'MRI');
});

test('migrations create all tables, are repeatable and insert no accounts', async () => {
  await db.exec('TRUNCATE users CASCADE');
  await migrate(); await migrate();
  assert.equal((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0);
  const tables = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows.map(row => row.tablename);
  for (const name of ['users', 'equipment', 'inspections', 'tickets', 'ticket_comments', 'sessions', 'activity', 'department_leave_requests']) assert.ok(tables.includes(name));
});

test('unauthenticated and inactive accounts cannot access leave', async () => {
  assert.equal((await invoke(authenticatedLeaves, null)).status, 401);
  await db.query("UPDATE users SET status = 'Inactive' WHERE id = $1", [staff.id]);
  assert.equal((await submit()).status, 403);
});

test('request uses authenticated owner and ignores supplied status/reviewer', async () => {
  const response = await submit(staff, { user_id: otherStaff.id, status: 'Approved', reviewer_id: manager.id });
  assert.equal(response.status, 201);
  const [row] = (await db.query('SELECT * FROM department_leave_requests')).rows;
  assert.equal(row.user_id, staff.id); assert.equal(row.status, 'Pending'); assert.equal(row.reviewer_id, null);
});

test('validates calendar dates, types, order and length', async () => {
  for (const input of [{ slot: 0 }, { slot: 26 }, { type: 'Short Vacation', slot: 28 }, { type: 'Annual' }, { type: 'Unknown' }, { reason: 123 }, { reason: 'x'.repeat(2001) }]) assert.equal((await submit(staff, input)).status, 400);
  assert.equal(validateLeave(request({ type: 'Short Vacation', slot: 27 })), null);
  assert.equal(calendarDays('2028-02-29', '2028-03-01'), 2);
  assert.equal(calendarDays('2027-01-10', '2027-01-10'), 1);
});

test('database prevents overlaps including shared boundary dates; adjacent leave is allowed', async () => {
  assert.equal((await submit()).status, 201);
  assert.equal((await submit()).status, 409);
  assert.equal((await submit(staff, { type: 'Short Vacation', slot: 2 })).status, 409);
  assert.equal((await submit(staff, { slot: 3 })).status, 201);
  assert.equal((await submit(peer)).status, 201);
});

test('an approved slot is booked for everyone; competing approvals cannot double-book', async () => {
  const a = (await submit()).body.request.id, b = (await submit(peer)).body.request.id;
  const results = await Promise.all([decide(supervisor, a, 'approve'), decide(supervisor, b, 'approve')]);
  assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
  assert.equal((await submit(otherStaff)).status, 409);
  assert.deepEqual((await invoke(leaves, staff, 'GET', null, '/api/leaves?view=slots')).body.booked, [{ type: 'Long Vacation', slot_no: 1 }]);
});

test('simultaneous duplicate submissions yield exactly one request', async () => {
  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(responses.map(row => row.status).sort(), [201, 409]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM department_leave_requests')).rows[0].n, 1);
});

test('list access is owner-only for staff; supervisor and managers see all', async () => {
  await submit(); await submit(peer); await submit(otherStaff);
  assert.equal((await invoke(leaves, staff)).body.requests.length, 1);
  assert.equal((await invoke(leaves, supervisor)).body.requests.length, 3);
  assert.equal((await invoke(leaves, otherSupervisor)).body.requests.length, 3);
  assert.equal((await invoke(leaves, manager)).body.requests.length, 3);
});

test('only supervisors approve; managers cannot submit or review', async () => {
  const id = (await submit()).body.request.id;
  assert.equal((await decide(peer, id, 'approve')).status, 403);
  assert.equal((await submit(manager)).status, 403);
  assert.equal((await decide(manager, id, 'approve')).status, 403);
  assert.equal((await decide(supervisor, id, 'approve', 'Approved note')).status, 200);
  const [row] = (await db.query('SELECT * FROM department_leave_requests WHERE id=$1', [id])).rows;
  assert.equal(row.status, 'Approved'); assert.equal(row.reviewer_id, supervisor.id); assert.ok(row.reviewed_at);
  assert.equal((await decide(otherSupervisor, id, 'reject', 'Late decision')).status, 409);
  assert.equal((await decide(staff, id, 'cancel')).status, 409);
});

test('supervisor can undo an approval: back to Pending, slot freed, decided again', async () => {
  const id = (await submit()).body.request.id;
  assert.equal((await decide(supervisor, id, 'revoke')).status, 409);
  assert.equal((await decide(supervisor, id, 'approve', 'ok')).status, 200);
  assert.equal((await decide(staff, id, 'revoke')).status, 403);
  assert.equal((await decide(manager, id, 'revoke')).status, 403);
  assert.equal((await decide(supervisor, id, 'revoke', 'Staffing changed')).status, 200);
  const [row] = (await db.query('SELECT * FROM department_leave_requests WHERE id=$1', [id])).rows;
  assert.equal(row.status, 'Pending'); assert.equal(row.reviewer_id, null); assert.equal(row.reviewed_at, null);
  assert.equal((await decide(supervisor, id, 'revoke')).status, 409);
  assert.equal((await decide(supervisor, id, 'approve')).status, 200);
});

test('current department and role override stale token claims', async () => {
  const id = (await submit()).body.request.id;
  await db.query("UPDATE users SET role='Technologist' WHERE id=$1", [supervisor.id]);
  assert.equal((await decide(supervisor, id, 'approve')).status, 403);
  await db.query("UPDATE users SET department='MRI' WHERE id=$1", [staff.id]);
  assert.equal((await decide(otherSupervisor, id, 'approve')).status, 200);
});

test('supervisor cannot submit leave requests', async () => {
  assert.equal((await submit(supervisor)).status, 403);
});

test('reject requires a note, and rejection releases overlapping dates', async () => {
  const id = (await submit()).body.request.id;
  assert.equal((await decide(supervisor, id, 'reject', '  ')).status, 400);
  assert.equal((await decide(supervisor, id, 'reject', 'Coverage needed')).status, 200);
  assert.equal((await submit()).status, 201);
});

test('only owner can cancel pending requests; concurrent decisions cannot overwrite each other', async () => {
  const id = (await submit()).body.request.id;
  assert.equal((await decide(peer, id, 'cancel')).status, 409);
  const responses = await Promise.all([decide(staff, id, 'cancel'), decide(supervisor, id, 'approve')]);
  assert.deepEqual(responses.map(row => row.status).sort(), [200, 409]);
});

test('team calendar shows only approved scoped absences, no type or private notes', async () => {
  const id = (await submit()).body.request.id;
  const otherId = (await submit(otherStaff, { slot: 2 })).body.request.id;
  await submit(peer);
  await decide(supervisor, id, 'approve', 'Private review note'); await decide(supervisor, otherId, 'approve');
  const url = '/api/leaves?view=calendar&from=2027-01-01&to=2027-01-31';
  const result = await invoke(leaves, peer, 'GET', null, url);
  assert.equal(result.body.entries.length, 1);
  assert.equal(result.body.entries[0].start_date, '2027-01-17');
  assert.deepEqual(Object.keys(result.body.entries[0]).sort(), ['id', 'user_id', 'name', 'department', 'start_date', 'end_date'].sort());
  assert.equal((await invoke(leaves, manager, 'GET', null, url)).body.entries.length, 2);
  assert.equal((await invoke(leaves, manager, 'GET', null, '/api/leaves?view=calendar&from=2027-01-01&to=2029-01-01')).status, 400);
});

test('manual account creation is admin-only, hashes passwords and rejects duplicates/escalation', async () => {
  const input = { name: 'Test manual account', username: 'test.manual', password: 'test-only-password-123', role: 'Technologist', department: 'X-Ray', badge: '', shift: '', email: '' };
  assert.equal((await invoke(users, staff, 'POST', input)).status, 403);
  assert.equal((await invoke(users, manager, 'POST', { ...input, role: 'Operations' })).status, 403);
  assert.equal((await invoke(users, manager, 'POST', { ...input, password: 'short' })).status, 400);
  assert.equal((await invoke(users, manager, 'POST', { ...input, password: 'أ'.repeat(40) })).status, 400);
  const result = await invoke(users, manager, 'POST', input);
  assert.equal(result.status, 201); assert.equal(result.body.user.password_hash, undefined);
  const [row] = (await db.query('SELECT password_hash FROM users WHERE id=$1', [result.body.user.id])).rows;
  assert.equal(await bcrypt.compare(input.password, row.password_hash), true);
  assert.equal((await invoke(users, manager, 'POST', input)).status, 409);
});

test('user admins can edit, reset and deactivate others, but not their own role or status', async () => {
  assert.equal((await invoke(users, staff, 'PATCH', { id: peer.id, badge: '1' })).status, 403);
  const edit = await invoke(users, supervisor, 'PATCH', { id: staff.id, badge: '71231', shift: 'Day', role: 'Supervisor' });
  assert.equal(edit.status, 200); assert.equal(edit.body.user.badge, '71231'); assert.equal(edit.body.user.role, 'Supervisor');
  assert.equal((await invoke(users, supervisor, 'PATCH', { id: supervisor.id, role: 'Operations' })).status, 403);
  assert.equal((await invoke(users, supervisor, 'PATCH', { id: supervisor.id, status: 'Inactive' })).status, 403);
  assert.equal((await invoke(users, manager, 'PATCH', { id: peer.id, status: 'Inactive' })).body.user.status, 'Inactive');
  assert.equal((await invoke(users, manager, 'PATCH', { id: peer.id, resetPassword: true })).status, 200);
  assert.equal((await invoke(users, manager, 'PATCH', { id: peer.id, assetAccess: true })).body.user.asset_access, true);
  assert.equal((await invoke(users, manager, 'PATCH', { id: peer.id, assetAccess: 'yes' })).status, 400);
  const [row] = (await db.query('SELECT password_hash FROM users WHERE id=$1', [peer.id])).rows;
  assert.equal(await bcrypt.compare('dris2026', row.password_hash), true);
});

test('long vacation two-week swap: partner accepts, supervisor approves, both halves move', async () => {
  const a = (await submit(staff, { slot: 1 })).body.request.id, b = (await submit(peer, { slot: 5 })).body.request.id;
  assert.equal((await decide(supervisor, a, 'approve')).status, 200); assert.equal((await decide(supervisor, b, 'approve')).status, 200);
  const partners = await invoke(leaves, staff, 'GET', undefined, '/api/leaves?view=partners');
  assert.deepEqual(partners.body.partners.map(p => p.id), [b]);
  const swap = { myRequestId: a, partnerRequestId: b, giveHalf: 2, takeHalf: 1 };
  assert.equal((await invoke(leaves, peer, 'POST', { swap: { ...swap, myRequestId: b, partnerRequestId: b } })).status, 409);
  const id = (await invoke(leaves, staff, 'POST', { swap })).body.swap.id;
  assert.equal((await invoke(leaves, staff, 'POST', { swap })).status, 409);
  assert.equal((await invoke(leaves, supervisor, 'PATCH', { swapId: id, action: 'approve' })).status, 409);
  assert.equal((await invoke(leaves, staff, 'PATCH', { swapId: id, action: 'accept' })).status, 409);
  assert.equal((await invoke(leaves, peer, 'PATCH', { swapId: id, action: 'accept' })).status, 200);
  assert.equal((await invoke(leaves, manager, 'PATCH', { swapId: id, action: 'approve' })).status, 403);
  assert.equal((await invoke(leaves, supervisor, 'PATCH', { swapId: id, action: 'approve' })).status, 200);
  const rows = (await db.query("SELECT user_id, slot_no, half, start_date::text s, end_date::text e FROM department_leave_requests WHERE status = 'Approved' ORDER BY user_id = $1 DESC, start_date", [staff.id])).rows;
  assert.deepEqual(rows.map(r => [r.user_id === staff.id, r.slot_no, r.half, r.s, r.e]), [
    [true, 1, 1, '2027-01-17', '2027-01-30'], [true, 5, 1, '2027-03-14', '2027-03-27'],
    [false, 1, 2, '2027-01-31', '2027-02-13'], [false, 5, 2, '2027-03-28', '2027-04-10']]);
  assert.equal((await invoke(leaves, staff, 'GET', undefined, '/api/leaves?view=swaps')).body.swaps[0].status, 'Approved');
  assert.equal((await submit(otherStaff, { slot: 1 })).status, 409);
});
