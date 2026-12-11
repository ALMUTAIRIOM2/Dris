export const LEAVE_TYPES = ['Long Vacation', 'Short Vacation'];
// 2027 vacation schedule (source: printed schedule). Slot number = index + 1; capacity one employee each.
export const LEAVE_SLOTS = {
  'Long Vacation': [
    ['2027-01-17', '2027-02-13'],
    ['2027-01-31', '2027-02-27'],
    ['2027-02-14', '2027-03-13'],
    ['2027-02-28', '2027-03-27'],
    ['2027-03-14', '2027-04-10'],
    ['2027-03-28', '2027-04-24'],
    ['2027-04-11', '2027-05-08'],
    ['2027-04-25', '2027-05-22'],
    ['2027-05-09', '2027-06-05'],
    ['2027-05-23', '2027-06-19'],
    ['2027-06-06', '2027-07-03'],
    ['2027-06-20', '2027-07-17'],
    ['2027-07-04', '2027-07-31'],
    ['2027-07-18', '2027-08-14'],
    ['2027-08-01', '2027-08-28'],
    ['2027-08-15', '2027-09-11'],
    ['2027-08-29', '2027-09-25'],
    ['2027-09-12', '2027-10-09'],
    ['2027-09-26', '2027-10-23'],
    ['2027-10-10', '2027-11-06'],
    ['2027-10-24', '2027-11-20'],
    ['2027-11-07', '2027-12-04'],
    ['2027-11-21', '2027-12-18'],
    ['2027-12-05', '2028-01-01'],
    ['2027-12-19', '2028-01-15']
  ],
  'Short Vacation': [
    ['2027-01-10', '2027-01-23'],
    ['2027-01-17', '2027-01-30'],
    ['2027-01-24', '2027-02-06'],
    ['2027-02-07', '2027-02-20'],
    ['2027-02-21', '2027-03-06'],
    ['2027-03-07', '2027-03-20'],
    ['2027-03-21', '2027-04-03'],
    ['2027-04-04', '2027-04-17'],
    ['2027-04-18', '2027-05-01'],
    ['2027-05-02', '2027-05-15'],
    ['2027-05-16', '2027-05-29'],
    ['2027-05-30', '2027-06-12'],
    ['2027-06-13', '2027-06-26'],
    ['2027-06-27', '2027-07-10'],
    ['2027-07-11', '2027-07-24'],
    ['2027-07-25', '2027-08-07'],
    ['2027-08-08', '2027-08-21'],
    ['2027-08-22', '2027-09-04'],
    ['2027-09-05', '2027-09-18'],
    ['2027-09-19', '2027-10-02'],
    ['2027-10-03', '2027-10-16'],
    ['2027-10-17', '2027-10-30'],
    ['2027-10-31', '2027-11-13'],
    ['2027-11-14', '2027-11-27'],
    ['2027-11-28', '2027-12-11'],
    ['2027-12-12', '2027-12-25'],
    ['2027-12-26', '2028-01-08']
  ]
};
export const slotOf = (type, slot) => (Number.isInteger(slot) && LEAVE_SLOTS[type]?.[slot - 1]) || null;
// Leave module permissions: Supervisor approves/rejects; Manager and Operations view only; staff submit.
export const REVIEW_ROLES = ['Supervisor'];
export const LEAVE_EXCLUDED = ['omar.harbi', 'nadiyah.otaibi', 'faisal.zahrani', 'hadeel.qahtani', 'mohammed.aqeeli', 'khalid.enezi', 'sara.dosari'];
export const hasLeaveAccess = user => Boolean(user?.username) && !LEAVE_EXCLUDED.includes(user.username.toLowerCase());
export const isReviewer = user => REVIEW_ROLES.includes(user?.role);
export const isGlobalReviewer = user => ['Supervisor', 'Manager', 'Operations'].includes(user?.role);
export const canSubmitLeave = user => user?.role === 'Technologist';
export const canReview = (user, request) => isReviewer(user) && user.id !== request.user_id;
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '2000-01-01' && value <= '2100-12-31';
}
export function calendarDays(start, end) {
  return validDate(start) && validDate(end) && end >= start
    ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1 : 0;
}
export function validateLeave(input) {
  if (!input || !LEAVE_TYPES.includes(input.type)) return 'Select Long Vacation or Short Vacation.';
  if (!slotOf(input.type, input.slot)) return 'Select an available vacation slot.';
  if (typeof input.reason !== 'string' || input.reason.length > 2000) return 'Notes must be at most 2,000 characters.';
  return null;
}
export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
