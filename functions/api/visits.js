// Unique-visitor counter (Cloudflare Pages Function). Needs a D1 database bound as DB.
// IP addresses are never stored: only a salted SHA-256 of each one.
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'No database bound as DB.' }, 501);
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'No client address.' }, 400);
  const db = env.DB;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS visitors (hash TEXT PRIMARY KEY)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)'),
    db.prepare("INSERT OR IGNORE INTO meta VALUES ('salt', ?)").bind(crypto.randomUUID()),
  ]);
  const salt = await db.prepare("SELECT value FROM meta WHERE key = 'salt'").first('value');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await db.prepare('INSERT OR IGNORE INTO visitors VALUES (?)').bind(hash).run();
  return json({ count: await db.prepare('SELECT COUNT(*) AS n FROM visitors').first('n') });
}
