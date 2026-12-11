// Who can manage user accounts (edit, reset password, activate/deactivate, change role).
export const USER_ADMIN_ROLES = ['Supervisor', 'Manager', 'Operations'];
export const USER_ADMIN_USERNAMES = ['omar'];
export const canManageUsers = user => Boolean(user) &&
  (USER_ADMIN_ROLES.includes(user.role) || USER_ADMIN_USERNAMES.includes(String(user.username || '').toLowerCase()));
