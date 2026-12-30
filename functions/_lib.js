// Shared helpers for the Pages Functions. No IP address is ever stored, only a salted hash.
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export const sha256 = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

export async function ipHash(db, request) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)'),
    db.prepare("INSERT OR IGNORE INTO meta VALUES ('salt', ?)").bind(crypto.randomUUID()),
  ]);
  const salt = await db.prepare("SELECT value FROM meta WHERE key = 'salt'").first('value');
  return sha256(salt + (request.headers.get('CF-Connecting-IP') || 'unknown'));
}
