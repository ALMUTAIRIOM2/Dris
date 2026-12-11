export const LEAVE_TYPES = ['Long Leave', 'Short Leave'];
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
  if (!input || !LEAVE_TYPES.includes(input.type)) return 'Select a valid leave type.';
  if (!validDate(input.startDate) || !validDate(input.endDate)) return 'Enter valid start and end dates.';
  if (input.endDate < input.startDate) return 'End date must be on or after start date.';
  if (typeof input.reason !== 'string' || input.reason.length > 2000) return 'Notes must be at most 2,000 characters.';
  return null;
}
export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
