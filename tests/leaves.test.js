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
const request = (overrides = {}) => ({ type: 'Long Leave', startDate: '2027-01-10', endDate: '2027-01-12', reason: 'Private request note', ...overrides });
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
  for (const input of [{ startDate: '2027-02-29' }, { endDate: '2027-01-01' }, { type: 'Unknown' }, { reason: 123 }, { reason: 'x'.repeat(2001) }]) assert.equal((await submit(staff, input)).status, 400);
  assert.equal(validateLeave(request({ startDate: '2028-02-29', endDate: '2028-03-01' })), null);
  assert.equal(calendarDays('2028-02-29', '2028-03-01'), 2);
  assert.equal(calendarDays('2027-01-10', '2027-01-10'), 1);
});

test('database prevents overlaps including shared boundary dates; adjacent leave is allowed', async () => {
  assert.equal((await submit()).status, 201);
  assert.equal((await submit()).status, 409);
  assert.equal((await submit(staff, { startDate: '2027-01-12', endDate: '2027-01-15' })).status, 409);
  assert.equal((await submit(staff, { startDate: '2027-01-13', endDate: '2027-01-15' })).status, 201);
  assert.equal((await submit(peer)).status, 201);
});

test('simultaneous duplicate submissions yield exactly one request', async () => {
  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(responses.map(row => row.status).sort(), [201, 409]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM department_leave_requests')).rows[0].n, 1);
});

test('list access is owner-only for staff and department-scoped for supervisors', async () => {
  await submit(); await submit(peer); await submit(otherStaff);
  assert.equal((await invoke(leaves, staff)).body.requests.length, 1);
  assert.equal((await invoke(leaves, supervisor)).body.requests.length, 2);
  assert.equal((await invoke(leaves, otherSupervisor)).body.requests.length, 1);
  assert.equal((await invoke(leaves, manager)).body.requests.length, 3);
});

test('approval authorization prevents staff, other department and self-review', async () => {
  const id = (await submit()).body.request.id;
  assert.equal((await decide(peer, id, 'approve')).status, 403);
  assert.equal((await decide(otherSupervisor, id, 'approve')).status, 409);
  const own = (await submit(manager)).body.request.id;
  assert.equal((await decide(manager, own, 'approve')).status, 409);
  assert.equal((await decide(supervisor, id, 'approve', 'Approved note')).status, 200);
  const [row] = (await db.query('SELECT * FROM department_leave_requests WHERE id=$1', [id])).rows;
  assert.equal(row.status, 'Approved'); assert.equal(row.reviewer_id, supervisor.id); assert.ok(row.reviewed_at);
  assert.equal((await decide(manager, id, 'reject', 'Late decision')).status, 409);
  assert.equal((await decide(staff, id, 'cancel')).status, 409);
});

test('current department and role override stale token claims', async () => {
  const id = (await submit()).body.request.id;
  await db.query("UPDATE users SET role='Technologist' WHERE id=$1", [supervisor.id]);
  assert.equal((await decide(supervisor, id, 'approve')).status, 403);
  await db.query("UPDATE users SET department='MRI' WHERE id=$1", [staff.id]);
  assert.equal((await decide(otherSupervisor, id, 'approve')).status, 200);
});

test('empty departments do not give supervisors access to other unassigned users', async () => {
  await db.query("UPDATE users SET department='' WHERE id IN ($1,$2)", [staff.id, supervisor.id]);
  const id = (await submit()).body.request.id;
  assert.equal((await invoke(leaves, supervisor)).body.requests.length, 0);
  assert.equal((await decide(supervisor, id, 'approve')).status, 409);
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
  const otherId = (await submit(otherStaff)).body.request.id;
  await submit(peer);
  await decide(supervisor, id, 'approve', 'Private review note'); await decide(manager, otherId, 'approve');
  const url = '/api/leaves?view=calendar&from=2027-01-01&to=2027-01-31';
  const result = await invoke(leaves, peer, 'GET', null, url);
  assert.equal(result.body.entries.length, 1);
  assert.equal(result.body.entries[0].start_date, '2027-01-10');
  assert.deepEqual(Object.keys(result.body.entries[0]).sort(), ['id', 'user_id', 'name', 'department', 'start_date', 'end_date'].sort());
  assert.equal((await invoke(leaves, manager, 'GET', null, url)).body.entries.length, 2);
  assert.equal((await invoke(leaves, manager, 'GET', null, '/api/leaves?view=calendar&from=2027-01-01&to=2029-01-01')).status, 400);
});

test('manual account creation is manager-only, hashes passwords and rejects duplicates/escalation', async () => {
  const input = { name: 'Test manual account', username: 'test.manual', password: 'test-only-password-123', role: 'Technologist', department: 'X-Ray', badge: '', shift: '', email: '' };
  assert.equal((await invoke(users, supervisor, 'POST', input)).status, 403);
  assert.equal((await invoke(users, manager, 'POST', { ...input, role: 'Operations' })).status, 403);
  assert.equal((await invoke(users, manager, 'POST', { ...input, password: 'short' })).status, 400);
  assert.equal((await invoke(users, manager, 'POST', { ...input, password: 'أ'.repeat(40) })).status, 400);
  const result = await invoke(users, manager, 'POST', input);
  assert.equal(result.status, 201); assert.equal(result.body.user.password_hash, undefined);
  const [row] = (await db.query('SELECT password_hash FROM users WHERE id=$1', [result.body.user.id])).rows;
  assert.equal(await bcrypt.compare(input.password, row.password_hash), true);
  assert.equal((await invoke(users, manager, 'POST', input)).status, 409);
});
