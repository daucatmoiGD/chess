// Positional features read directly from the board: material, structure, king safety, activity, plans.
import { Chess } from '../../vendor/chess.js';
import { VALUE, NAME, pieces, hangingPieces } from './tactics.js';

const FILES = 'abcdefgh';
const SIDE = { w: 'White', b: 'Black' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const fileOf = (p) => FILES.indexOf(p.square[0]);
const rankOf = (p) => +p.square[1];

export function material(game) {
  const count = (c) => pieces(game, c).reduce((o, p) => ((o[p.type] = (o[p.type] || 0) + 1), o), {});
  const w = count('w'), b = count('b');
  const diff = ['p','n','b','r','q'].reduce((s, t) => s + VALUE[t] * ((w[t] || 0) - (b[t] || 0)), 0);
  return { w, b, diff, bishopPair: { w: w.b >= 2, b: b.b >= 2 } };
}

export function pawnStructure(game, color) {
  const mine = pieces(game, color).filter((p) => p.type === 'p');
  const theirs = pieces(game, other(color)).filter((p) => p.type === 'p');
  const files = Array(8).fill(0);
  mine.forEach((p) => files[fileOf(p)]++);
  const ahead = (p, q) => (color === 'w' ? rankOf(q) > rankOf(p) : rankOf(q) < rankOf(p));
  return {
    doubled: [...FILES].filter((_, i) => files[i] > 1),
    isolated: mine.filter((p) => !files[fileOf(p) - 1] && !files[fileOf(p) + 1]).map((p) => p.square),
    passed: mine.filter((p) => !theirs.some((q) => Math.abs(fileOf(q) - fileOf(p)) <= 1 && ahead(p, q))).map((p) => p.square),
    islands: files.reduce((n, c, i) => n + (c && !files[i - 1] ? 1 : 0), 0),
    files,
  };
}

export function kingSafety(game, color) {
  const king = pieces(game, color).find((p) => p.type === 'k');
  const dir = color === 'w' ? 1 : -1;
  const kf = fileOf(king), kr = rankOf(king);
  let shield = 0;
  const openFiles = [];
  for (let f = Math.max(0, kf - 1); f <= Math.min(7, kf + 1); f++) {
    for (const step of [1, 2]) {
      const r = kr + dir * step;
      const p = r >= 1 && r <= 8 ? game.get(FILES[f] + r) : null;
      if (p?.type === 'p' && p.color === color) { shield++; break; }
    }
    if (!pieces(game, color).some((p) => p.type === 'p' && fileOf(p) === f)) openFiles.push(FILES[f]);
  }
  const attackers = new Set();
  for (let f = Math.max(0, kf - 1); f <= Math.min(7, kf + 1); f++) {
    for (let r = Math.max(1, kr - 1); r <= Math.min(8, kr + 1); r++) {
      game.attackers(FILES[f] + r, other(color)).forEach((s) => attackers.add(s));
    }
  }
  const enemyHeavy = pieces(game, other(color)).filter((p) => 'qr'.includes(p.type)).length;
  const home = kr === (color === 'w' ? 1 : 8);
  return { square: king.square, shield, openFiles, attackers: attackers.size,
    castled: home && (kf <= 2 || kf >= 6), central: kf >= 3 && kf <= 4,
    endgame: enemyHeavy === 0 || pieces(game, other(color)).filter((p) => !'pk'.includes(p.type)).length <= 2 };
}

export function activity(game, color) {
  let squares = 0, center = 0;
  for (const f of FILES) for (let r = 1; r <= 8; r++) if (game.isAttacked(f + r, color)) squares++;
  for (const s of ['d4','e4','d5','e5']) center += game.attackers(s, color).length + (game.get(s)?.color === color ? 1 : 0);
  const rank = color === 'w' ? 1 : 8;
  const undeveloped = [['b','n'],['g','n'],['c','b'],['f','b']]
    .filter(([f, t]) => { const p = game.get(f + rank); return p && p.color === color && p.type === t; })
    .map(([f]) => f + rank);
  const files = pawnStructure(game, color).files, enemy = pawnStructure(game, other(color)).files;
  const rooksOpen = pieces(game, color).filter((p) => p.type === 'r' && !files[fileOf(p)])
    .map((p) => ({ square: p.square, open: !enemy[fileOf(p)] }));
  return { squares, center, undeveloped, rooksOpen };
}

export function strategicPlans(fen, color) {
  const game = new Chess(fen);
  const me = SIDE[color], plans = [];
  const k = kingSafety(game, color), ek = kingSafety(game, other(color));
  const a = activity(game, color), ps = pawnStructure(game, color), es = pawnStructure(game, other(color));
  const m = material(game), lead = color === 'w' ? m.diff : -m.diff;
  const opening = +fen.split(' ')[5] <= 12;
  if (k.endgame) plans.push('This is an endgame: bring your king toward the centre and push passed pawns.');
  else if (k.central && opening) plans.push('Castle soon to take your king out of the centre.');
  if (a.undeveloped.length && opening) plans.push(`Finish development: the pieces on ${a.undeveloped.join(', ')} are still at home.`);
  if (ps.passed.length) plans.push(`Support and advance your passed pawn${ps.passed.length > 1 ? 's' : ''} on ${ps.passed.join(', ')}.`);
  if (es.passed.length) plans.push(`Blockade the opponent's passed pawn on ${es.passed.join(', ')}.`);
  if (es.isolated.length) plans.push(`Target the isolated pawn${es.isolated.length > 1 ? 's' : ''} on ${es.isolated.join(', ')}.`);
  const open = [...FILES].filter((_, i) => !ps.files[i] && !es.files[i]);
  if (open.length && pieces(game, color).some((p) => p.type === 'r')) plans.push(`Put a rook on the open ${open.join('/')}-file.`);
  if (!ek.endgame && (ek.openFiles.length || ek.shield <= 1) && !opening) plans.push('The enemy king has weak cover: bring more pieces toward it.');
  if (lead >= 2) plans.push('You are ahead in material: trade pieces (not pawns) and keep your king safe.');
  if (lead <= -2) plans.push('You are behind in material: keep pieces on, look for activity and counterplay.');
  if (!plans.length) plans.push(`${me} has no obvious structural target: improve your least active piece and watch the opponent's threats.`);
  return plans.slice(0, 5);
}

/** Full plain-language description of a position. */
export function describePosition(fen) {
  const game = new Chess(fen);
  const m = material(game);
  const sections = [];
  sections.push({ title: 'Material', lines: [m.diff === 0 ? 'Material is level.' : `${SIDE[m.diff > 0 ? 'w' : 'b']} is ahead by ${Math.abs(m.diff)} point(s) of material.`,
    ...['w','b'].filter((c) => m.bishopPair[c] && !m.bishopPair[other(c)]).map((c) => `${SIDE[c]} has the bishop pair.`)] });
  const king = [], act = [], pawn = [], threats = [];
  for (const c of ['w','b']) {
    const k = kingSafety(game, c), a = activity(game, c), p = pawnStructure(game, c);
    king.push(k.endgame ? `${SIDE[c]}'s king (${k.square}) can be active: few attacking pieces remain.`
      : `${SIDE[c]}'s king on ${k.square}: ${k.shield}/3 shield pawns${k.openFiles.length ? `, open file(s) ${k.openFiles.join(', ')} next to it` : ''}, ${k.attackers} enemy attacker(s) nearby.`);
    act.push(`${SIDE[c]} controls ${a.squares} squares, centre pressure ${a.center}${a.undeveloped.length ? `, ${a.undeveloped.length} minor piece(s) undeveloped` : ''}${a.rooksOpen.map((r) => `, rook on ${r.open ? 'open' : 'half-open'} file (${r.square})`).join('')}.`);
    const bits = [];
    if (p.passed.length) bits.push(`passed pawns ${p.passed.join(', ')}`);
    if (p.isolated.length) bits.push(`isolated pawns ${p.isolated.join(', ')}`);
    if (p.doubled.length) bits.push(`doubled pawns on the ${p.doubled.join(', ')}-file`);
    pawn.push(`${SIDE[c]}: ${bits.join('; ') || 'healthy structure'} (${p.islands} pawn island(s)).`);
    for (const h of hangingPieces(fen, c)) threats.push(`${SIDE[c]}'s ${NAME[h.type]} on ${h.square} can be won.`);
  }
  sections.push({ title: 'King safety', lines: king }, { title: 'Piece activity', lines: act }, { title: 'Pawn structure', lines: pawn });
  if (threats.length) sections.push({ title: 'Loose pieces', lines: threats });
  sections.push({ title: `Plans for ${SIDE[game.turn()]} (to move)`, lines: strategicPlans(fen, game.turn()) });
  return sections;
}
