// Client for the community openings API.
export async function community(method = 'GET', { id, body, password } = {}) {
  let res;
  try {
    res = await fetch(`api/openings${id ? `?id=${encodeURIComponent(id)}` : ''}`, {
      method, body: body && JSON.stringify(body), headers: password ? { 'X-Admin-Password': encodeURIComponent(password) } : {} });
  } catch { throw new Error('You are offline. Community openings need a connection.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'The online database is not set up.');
  return data;
}
