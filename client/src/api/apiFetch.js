// fetch for signed-in API calls: reports an ended session (401) so the app can return to sign-in.
// The session itself is an HttpOnly cookie, which scripts cannot read; nothing is kept in localStorage.
let handler = null;

export function onUnauthorized(fn) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

export async function apiFetch(url, init) {
  const res = await fetch(url, init);
  if (res.status === 401) handler?.();
  return res;
}
