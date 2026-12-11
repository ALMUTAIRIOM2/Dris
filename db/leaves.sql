-- No employee records or sample requests are inserted by this migration.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS department_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('Long Vacation','Short Vacation','Annual','Mid-year','Sick','Emergency','Unpaid','Other')),
  start_date DATE NOT NULL CHECK (start_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
  end_date DATE NOT NULL CHECK (end_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31' AND end_date >= start_date),
  reason TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 2000),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected','Cancelled')),
  reviewer_id UUID REFERENCES users(id),
  review_note TEXT NOT NULL DEFAULT '' CHECK (length(review_note) <= 2000),
  reviewed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reviewer_id IS NULL OR reviewer_id <> user_id),
  CONSTRAINT leave_no_overlap EXCLUDE USING gist (
    user_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (status IN ('Pending','Approved'))
);
CREATE INDEX IF NOT EXISTS idx_department_leave_requests_status_dates ON department_leave_requests(status, start_date, end_date);

-- Fixed 2027 vacation slots: one approved employee per slot (enforced by unique index).
ALTER TABLE department_leave_requests ADD COLUMN IF NOT EXISTS slot_no INT;
ALTER TABLE department_leave_requests DROP CONSTRAINT IF EXISTS department_leave_requests_type_check;
ALTER TABLE department_leave_requests ADD CONSTRAINT department_leave_requests_type_check CHECK (type IN ('Long Vacation','Short Vacation','Annual','Mid-year','Sick','Emergency','Unpaid','Other'));
ALTER TABLE department_leave_requests DROP CONSTRAINT IF EXISTS leave_slot_check;
ALTER TABLE department_leave_requests ADD CONSTRAINT leave_slot_check CHECK (
  (type = 'Long Vacation' AND slot_no BETWEEN 1 AND 25) OR (type = 'Short Vacation' AND slot_no BETWEEN 1 AND 27)
  OR (type NOT IN ('Long Vacation','Short Vacation') AND slot_no IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS leave_slot_one_approved ON department_leave_requests(type, slot_no) WHERE status = 'Approved';
