// ============================================================
// DRIS — frontend API client
// Thin wrapper over fetch that attaches the auth token and
// talks to the /api serverless functions.
// ============================================================

const TOKEN_KEY = 'dris_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // auth
  login: (username, password) => request('/auth/login', { method: 'POST', body: { username, password } }),
  me: () => request('/auth/me'),
  pushSubscribe: (subscription) => request('/auth/me', { method: 'POST', body: { subscription } }),
  pushUnsubscribe: (endpoint) => request('/auth/me', { method: 'DELETE', body: { endpoint } }),
  passkey: (payload) => request('/auth/passkey', { method: 'POST', body: payload }),

  // equipment
  equipment: () => request('/equipment'),
  moveEquipment: (id, location) => request('/equipment', { method: 'PATCH', body: { id, location } }),
  scanTag: (code) => request('/equipment', { method: 'POST', body: { code } }),

  // inspections (GET is role-scoped on the server)
  inspections: () => request('/inspections'),
  submitInspection: (equipId, answers, comment, scanToken) =>
    request('/inspections', { method: 'POST', body: { equipId, answers, comment, scanToken } }),

  // tickets
  tickets: () => request('/tickets'),
  createTicket: (payload) => request('/tickets', { method: 'POST', body: payload }),
  ticketPhoto: (id) => request(`/tickets?photo=${encodeURIComponent(id)}`),
  addTicketPhoto: (ticketId, photo) => request('/tickets', { method: 'POST', body: { ticketId, photo } }),
  commentTicket: (ticketId, body) => request('/tickets/comment', { method: 'POST', body: { ticketId, body } }),

  // sessions
  session: () => request('/sessions'),
  startSession: (equipId, scanToken) => request('/sessions', { method: 'POST', body: { equipId, scanToken } }),
  endSession: () => request('/sessions', { method: 'DELETE' }),

  // leave requests
  leaves: () => request('/leaves'),
  leaveCalendar: (from, to) => request(`/leaves?view=calendar&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  changePassword: (currentPassword, newPassword) => request('/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),
  leaveSlots: () => request('/leaves?view=slots'),
  leaveSwaps: () => request('/leaves?view=swaps'),
  swapPartners: () => request('/leaves?view=partners'),
  requestSwap: (swap) => request('/leaves', { method: 'POST', body: { swap } }),
  updateSwap: (swapId, action, note = '') => request('/leaves', { method: 'PATCH', body: { swapId, action, note } }),
  requestLeave: (payload) => request('/leaves', { method: 'POST', body: payload }),
  reviewLeave: (id, action, note = '') => request('/leaves', { method: 'PATCH', body: { id, action, note } }),
  createUser: (payload) => request('/users', { method: 'POST', body: payload }),
  updateUser: (payload) => request('/users', { method: 'PATCH', body: payload }),

  // misc
  activity: () => request('/activity'),
  users: () => request('/users'),
};
