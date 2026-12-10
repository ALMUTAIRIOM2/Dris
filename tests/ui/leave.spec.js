import { test, expect } from '@playwright/test';

// Browser fixtures are isolated API mocks, never production accounts.
const ids = { staff: '00000000-0000-4000-8000-000000000001', manager: '00000000-0000-4000-8000-000000000002' };
async function openApp(page, role = 'Technologist', existing = []) {
  const user = { id: role === 'Technologist' ? ids.staff : ids.manager, name: 'Test account', username: 'test.account', role, department: 'X-Ray' };
  const records = [...existing];
  let nextId = 10;
  await page.addInitScript(() => localStorage.setItem('dris_token', 'isolated-browser-test-token'));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname, method = route.request().method();
    const body = method === 'GET' ? null : route.request().postDataJSON();
    let data = {};
    if (path === '/api/auth/me') data = { user };
    if (path === '/api/equipment') data = { equipment: [] };
    if (path === '/api/inspections') data = { inspections: [] };
    if (path === '/api/tickets') data = { tickets: [] };
    if (path === '/api/activity') data = { activity: [] };
    if (path === '/api/sessions') data = { session: null };
    if (path === '/api/users') data = method === 'POST' ? { user: { ...body, id: 'manual-user', status: 'Active', password: undefined } } : { users: [] };
    if (path === '/api/leaves') {
      if (method === 'POST') {
        const row = { id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, user_id: user.id, name: user.name, department: user.department, type: body.type, start_date: body.startDate, end_date: body.endDate, reason: body.reason, days: 3, status: 'Pending', review_note: '' };
        records.unshift(row); data = { request: row };
      } else if (method === 'PATCH') {
        const row = records.find(item => item.id === body.id);
        row.status = { approve: 'Approved', reject: 'Rejected', cancel: 'Cancelled' }[body.action]; row.review_note = body.note;
        data = { request: row };
      } else if (url.searchParams.get('view') === 'calendar') data = { entries: records.filter(item => item.status === 'Approved') };
      else data = { requests: records };
    }
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Leave management', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Leave management' })).toBeVisible();
  return { user, records };
}

test('empty account can submit and cancel leave without sample rows', async ({ page }) => {
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'No leave requests' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Approvals' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Request leave', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Start date').fill('2027-01-10'); await dialog.getByLabel('End date').fill('2027-01-12');
  await expect(dialog.getByText('3 calendar days')).toBeVisible();
  await dialog.getByLabel('Notes (optional)').fill('Browser test request');
  await dialog.getByRole('button', { name: 'Submit request' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Pending');
  await page.getByRole('button', { name: 'Cancel request' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.locator('tbody')).toContainText('Cancelled');
});

test('manager reviews employee request, sees calendar and exports CSV', async ({ page }) => {
  await openApp(page, 'Manager', [{ id: '00000000-0000-4000-8000-000000000003', user_id: ids.staff, name: 'Test employee', department: 'X-Ray', type: 'Annual', start_date: '2027-01-10', end_date: '2027-01-12', days: 3, status: 'Pending', reason: '', review_note: '' }]);
  await page.getByRole('tab', { name: 'Approvals' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Review note (optional)').fill('Coverage checked');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.locator('tbody')).toContainText('Approved');
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('leave-requests.csv');
  await page.getByRole('tab', { name: 'Team calendar' }).click();
  await expect(page.getByText('Approved leave only', { exact: false })).toBeVisible();
  await expect(page.locator('.lv-calendar')).toBeVisible();
});

test('manager manually adds a user through the existing Users page', async ({ page }) => {
  await openApp(page, 'Manager');
  await page.getByRole('button', { name: 'Users', exact: true }).click();
  await page.getByRole('button', { name: 'Add user', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill('Test manual employee');
  await dialog.getByLabel('Username').fill('test.manual');
  await dialog.getByLabel('Department', { exact: true }).fill('X-Ray');
  await dialog.getByLabel('Password', { exact: true }).fill('test-only-password-123');
  await dialog.getByRole('button', { name: 'Create user' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('tbody')).toContainText('Test manual employee');
});

test('API failure remains visible and does not masquerade as an empty calendar', async ({ page }) => {
  await openApp(page);
  await page.route('**/api/leaves?view=calendar**', route => route.fulfill({ status: 500, json: { error: 'Calendar is unavailable' } }));
  await page.getByRole('tab', { name: 'Team calendar' }).click();
  await expect(page.getByRole('alert')).toContainText('Calendar is unavailable');
  await expect(page.locator('.lv-calendar')).toHaveCount(0);
});

test('mobile leave page fits the viewport and request form is usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Open the sidebar before selecting the page on mobile.
  await page.addInitScript(() => localStorage.setItem('dris_token', 'isolated-browser-test-token'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Request leave', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Request leave', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Submit request' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
  await page.getByRole('tab', { name: 'Team calendar' }).click();
  await expect(page.locator('.lv-calendar')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
