// Community openings: anyone can read every entry and submit new ones (no accounts). New entries are
// "unverified". Only the holder of ADMIN_PASSWORD (a Pages secret) sorts or deletes them.
import { json, sha256, ipHash } from '../_lib.js';
import { GameTree } from '../../js/core/gametree.js';

const DAILY_SUBMISSIONS = 10, DAILY_BAD_PASSWORDS = 20, MAX_PENDING = 500;
const STATUSES = ['unverified', 'verified', 'experimental'], CATEGORIES = ['funny', 'useful', 'hope'];

async function setup(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS community (id TEXT PRIMARY KEY, name TEXT, author TEXT, side TEXT, description TEXT, pgn TEXT UNIQUE, approved INTEGER DEFAULT 0, created TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, n INTEGER)'),
  ]);
  // Databases created by the first version only had an "approved" flag.
  const { results } = await env.DB.prepare('PRAGMA table_info(community)').all();
  if (!results.some((c) => c.name === 'status')) {
    await env.DB.batch([
      env.DB.prepare("ALTER TABLE community ADD COLUMN status TEXT DEFAULT 'unverified'"),
      env.DB.prepare("ALTER TABLE community ADD COLUMN category TEXT DEFAULT ''"),
      env.DB.prepare("UPDATE community SET status = 'verified', category = 'useful' WHERE approved = 1"),
    ]);
  }
}
const limitKey = async (env, request, kind) => `${kind}:${new Date().toISOString().slice(0, 10)}:${await ipHash(env.DB, request)}`;
const used = async (env, key) => (await env.DB.prepare('SELECT n FROM limits WHERE key = ?').bind(key).first('n')) || 0;
const bump = (env, key) => env.DB.prepare('INSERT INTO limits VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET n = n + 1').bind(key).run();

/** null when the request has no password, true/false otherwise; 'locked' after too many failures. */
async function admin(env, request) {
  const given = request.headers.get('X-Admin-Password');
  if (given === null) return null;
  const key = await limitKey(env, request, 'badpw');
  if (await used(env, key) >= DAILY_BAD_PASSWORDS) return 'locked';
  const ok = !!env.ADMIN_PASSWORD && await sha256(decodeURIComponent(given)) === await sha256(env.ADMIN_PASSWORD);
  if (!ok) await bump(env, key);
  return ok;
}

export async function onRequest({ request, env }) {
  if (!env.DB) return json({ error: 'The online database is not set up.' }, 501);
  await setup(env);
  const auth = await admin(env, request);
  if (auth === 'locked') return json({ error: 'Too many wrong passwords today.' }, 429);
  if (auth === false) return json({ error: 'Wrong password.' }, 401);
  const id = new URL(request.url).searchParams.get('id');

  if (request.method === 'GET') {
    const { results } = await env.DB.prepare("SELECT id, name, author, side, description, pgn, status, category, created FROM community ORDER BY status = 'unverified', created DESC LIMIT 1000").all();
    return json({ openings: results });
  }
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 20000) return json({ error: 'That opening is too large.' }, 413);
    let row;
    try {
      const r = JSON.parse(text);
      const name = String(r.name || '').trim().slice(0, 120);
      const tree = GameTree.fromPGN(String(r.pgn || ''));
      if (!name || !tree.mainline().length) throw new Error('empty');
      row = [crypto.randomUUID(), name, String(r.author || '').trim().slice(0, 60), r.side === 'b' ? 'b' : 'w',
        String(r.description || '').trim().slice(0, 1000), tree.toPGN(), new Date().toISOString()];
    } catch { return json({ error: 'A name and legal moves are required.' }, 400); }
    const key = await limitKey(env, request, 'submit');
    if (await used(env, key) >= DAILY_SUBMISSIONS) return json({ error: 'Daily submission limit reached. Try again tomorrow.' }, 429);
    if (await env.DB.prepare('SELECT COUNT(*) AS n FROM community WHERE status = \'unverified\'').first('n') >= MAX_PENDING) return json({ error: 'The review queue is full.' }, 429);
    const done = await env.DB.prepare('INSERT OR IGNORE INTO community (id, name, author, side, description, pgn, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...row).run();
    if (!done.meta.changes) return json({ error: 'These moves have already been submitted.' }, 409);
    await bump(env, key);
    return json({ ok: true }, 201);
  }
  if (!auth) return json({ error: 'Moderator password required.' }, 401);
  if (request.method === 'PATCH') {
    const { status, category = '' } = await request.json().catch(() => ({}));
    if (!STATUSES.includes(status) || (status === 'verified') !== CATEGORIES.includes(category)) return json({ error: 'Choose a valid section.' }, 400);
    await env.DB.prepare('UPDATE community SET status = ?, category = ? WHERE id = ?').bind(status, category, id).run();
  }
  else if (request.method === 'DELETE') await env.DB.prepare('DELETE FROM community WHERE id = ?').bind(id).run();
  else return json({ error: 'Not supported.' }, 405);
  return json({ ok: true });
}
