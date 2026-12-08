const SESSION_KEY = 'smart-opd.staff.access-token';
function readStoredToken(): string | null {
  try { return window.localStorage.getItem(SESSION_KEY); } catch { return null; }
}
let accessToken: string | null = readStoredToken();
export function getAccessToken() { return accessToken; }
export function setAccessToken(token: string | null) {
  accessToken = token;
  try {
    if (token) window.localStorage.setItem(SESSION_KEY, token);
    else window.localStorage.removeItem(SESSION_KEY);
  } catch { /* Trình duyệt có thể chặn lưu trữ; phiên trong bộ nhớ vẫn hoạt động. */ }
}
window.addEventListener('storage', event => {
  if ((event.key === SESSION_KEY || event.key === null) && !readStoredToken()) {
    accessToken = null;
    window.dispatchEvent(new Event('session-expired'));
  }
});
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.delete('Authorization');
  const requestToken = accessToken;
  if (requestToken) headers.set('Authorization', `Bearer ${requestToken}`);
  const response = await window.fetch(input, { ...init, headers });
  if (response.status === 401 && requestToken && requestToken === accessToken) {
    setAccessToken(null);
    window.dispatchEvent(new Event('session-expired'));
  }
  return response;
}
