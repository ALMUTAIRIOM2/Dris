// Who can manage user accounts (edit, reset password, activate/deactivate, change role).
export const USER_ADMIN_ROLES = ['Supervisor', 'Manager', 'Operations'];
export const USER_ADMIN_USERNAMES = ['omar'];
export const canManageUsers = user => Boolean(user) &&
  (USER_ADMIN_ROLES.includes(user.role) || USER_ADMIN_USERNAMES.includes(String(user.username || '').toLowerCase()));

// Extra per-person permissions for staff accounts (usernames, lowercase).
const has = (user, names) => names.includes(String(user?.username || '').toLowerCase());
const SUPERVISOR_UP = ['Supervisor', 'Manager', 'Operations'];
// Rooms, portables, daily inspection and maintenance are locked to these people until NFC tags arrive.
export const ASSET_ACCESS_USERNAMES = ['majeed', 'shahraniab', 'otibimo', 'omar', 'a.faifi', 'alanoud', 'm.aqeeli', 'abadi'];
export const LOCKED_PAGES = ['portable', 'rooms', 'inspection', 'tickets'];
export const canUseAssets = user => has(user, ASSET_ACCESS_USERNAMES);
export const canManageTickets = user => canUseAssets(user) && (SUPERVISOR_UP.includes(user?.role) || has(user, ['omar', 'nadeem', 'a.faifi']));
export const canSeeAllInspections = user => SUPERVISOR_UP.includes(user?.role) || has(user, ['omar', 'a.faifi']);
// Daily inspections and equipment sessions: hands-on staff only (managers and operations view results).
export const INSPECTOR_ROLES = ['Technologist', 'Supervisor'];
export const canInspect = user => INSPECTOR_ROLES.includes(user?.role) && canUseAssets(user);
