# Department leave requests

Employees submit their own leave requests. Supervisors review requests within their exact department; Managers and Operations review across departments. No one can review their own request. Only the owner can cancel a pending request. Approved requests appear in the team calendar without private notes or leave types. Overlapping pending/approved requests for the same employee are rejected by PostgreSQL.

## Enable on an existing deployment

1. Run `db/leaves.sql` in the existing Neon database SQL editor, **before publishing this branch**. It adds the leave table and `btree_gist` extension; it creates no employee records and does not reset existing data. Alternatively, run `npm run db:migrate` with the existing `DATABASE_URL` provided through the environment; this applies the base schema and leave schema in one transaction.
2. Merge the branch into the Vercel production branch and let the build deploy.
3. Sign in as Manager or Operations. Open **Users → Add user** and enter staff manually. Use the same department spelling for staff and their supervisor. No new sample users or requests are included. Do **not** run `npm run db:seed` on the live database; the existing script contains demo data.
4. Staff use **Leave management → Request leave**. Reviewers use **Approvals**. Team members see approved absences under **Team calendar**.

Dates count inclusive calendar days, including weekends. This feature does not calculate official leave balances or enforce staffing quotas. Pending requests can be cancelled; approved/rejected decisions are final in this version. CSV export follows the visible request filter. Calendar dates use Riyadh's current date.

## Verification

`npm ci`, `npm test`, `npm run build`.
Browser checks: `npx playwright install chromium`, then `npm run test:ui`. An installed Chromium can be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

Backend tests use an isolated in-memory PostgreSQL engine, including the real schema and exclusion constraint. Browser tests mock API responses and do not access production. No production migration or deployment is performed by these tests.

The new feature uses `department_leave_requests`. Any legacy `leave_requests` table remains untouched.
