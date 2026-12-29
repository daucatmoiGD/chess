// Built-in opening data (lichess-org/chess-openings, CC0) plus family guides.
let data;
export const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

export function categoryOf(moves) {
  const [a, b] = moves.split(' ');
  if (a === 'e4') return b === 'e5' ? 'Open Games' : 'Semi-Open Games';
  if (a === 'd4') return b === 'd5' ? 'Closed Games' : b === 'Nf6' ? 'Indian Defenses' : 'Other Systems';
  if (['c4', 'Nf3', 'g3', 'b3', 'f4', 'b4'].includes(a)) return 'Flank Openings';
  return 'Other Systems';
}
export const CATEGORIES = ['Open Games', 'Semi-Open Games', 'Closed Games', 'Indian Defenses', 'Flank Openings', 'Gambits', 'Other Systems'];

export async function loadOpenings() {
  data ||= (async () => {
    const [list, guides] = await Promise.all(['openings.json', 'openings-info.json'].map(async (f) => {
      const res = await fetch(new URL(`../../data/${f}`, import.meta.url));
      if (!res.ok) throw new Error('The opening database is not available offline yet.');
      return res.json();
    }));
    const all = list.map(([eco, name, moves, key]) => ({ eco, name, moves, key, category: categoryOf(moves) }));
    const byKey = new Map(all.map((o) => [o.key, o]));
    return { all, byKey, guides };
  })().catch((e) => { data = null; throw e; });
  return data;
}

export function guideFor(db, name) {
  const family = name.split(':')[0];
  const keys = Object.keys(db.guides).filter((k) => family === k || name === k || name.startsWith(`${k}:`) || name.startsWith(`${k},`));
  return keys.length ? db.guides[keys.sort((a, b) => b.length - a.length)[0]] : null;
}

/** Deepest known opening reached by a list of FENs (game positions after each move). */
export function identify(db, fens) {
  let found = null;
  fens.forEach((fen, i) => { const o = db.byKey.get(epd(fen)); if (o) found = { ...o, ply: i + 1 }; });
  return found;
}

/** Search by name, ECO code or a move sequence such as "1. e4 c5 2. Nf3". */
export function searchOpenings(db, query, category) {
  let list = db.all;
  if (category) list = list.filter((o) => (category === 'Gambits' ? /gambit/i.test(o.name) : o.category === category));
  const q = query.trim();
  if (!q) return list;
  if (/^[a-e]\d{0,2}$/i.test(q) && q.length > 1) return list.filter((o) => o.eco.startsWith(q.toUpperCase()));
  const moveQuery = q.replace(/\d+\.(\.\.)?/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?( |$)/.test(moveQuery)) {
    return list.filter((o) => `${o.moves} `.startsWith(`${moveQuery} `));
  }
  const words = q.toLowerCase().split(/\s+/);
  return list.filter((o) => words.every((w) => o.name.toLowerCase().includes(w)));
}

export function continuations(db, sans) {
  const prefix = sans.join(' ');
  const next = new Map();
  for (const o of db.all) {
    if (prefix && !`${o.moves} `.startsWith(`${prefix} `)) continue;
    const move = o.moves.split(' ')[sans.length];
    if (!move) continue;
    const e = next.get(move) || { san: move, lines: 0, name: null };
    e.lines++;
    if (!e.name || o.moves.length < e.len) { e.name = o.name; e.eco = o.eco; e.len = o.moves.length; }
    next.set(move, e);
  }
  return [...next.values()].sort((a, b) => b.lines - a.lines);
}
