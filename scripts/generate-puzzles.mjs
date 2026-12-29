// Generates puzzles from engine games and verifies each one with Stockfish.
//   npm i stockfish@19 && node scripts/generate-puzzles.mjs <path-to-stockfish-npm-dir> <seed> <minutes> <out.json>
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Chess } from '../vendor/chess.js';
import { parseInfo } from '../js/engine/uci.js';
import { detectMotifs, materialSwing, playUci } from '../js/coach/tactics.js';

const [, , pkg, seed = '1', minutes = '10', out = 'puzzles.json'] = process.argv;
const require = createRequire(`${pkg}/index.js`);
let rnd = Number(seed) * 9973;
const random = () => ((rnd = (rnd * 48271) % 2147483647) / 2147483647);

let listener;
const sf = require(`${pkg}/index.js`)('lite-single', (l) => listener?.(l));
await new Promise((r) => setTimeout(r, 500));
const send = (c) => sf.processCommand(c);
const search = (fen, depth, multipv = 2) => new Promise((resolve) => {
  const lines = [];
  listener = (l) => {
    if (l.startsWith('bestmove')) resolve(lines.filter(Boolean));
    const i = parseInfo(l);
    if (i && !i.bound) lines[i.multipv - 1] = i;
  };
  send(`setoption name MultiPV value ${multipv}`); send(`position fen ${fen}`); send(`go depth ${depth}`);
});
const cp = (l) => (l.scoreType === 'mate' ? Math.sign(l.score) * (100000 - Math.abs(l.score)) : l.score);
const LIMITS = { 'Mate in 1': 14, 'Mate in 2': 14, 'Mate in 3': 10 };
const puzzles = [], count = {}, seen = new Set();

async function tryPuzzle(fen) {
  const quick = await search(fen, 9);
  if (quick.length < 2) return;
  const [a, b] = quick;
  const isMate = a.scoreType === 'mate' && a.score > 0 && a.score <= 3;
  if (!isMate && !(cp(a) >= 180 && cp(a) - cp(b) >= 180)) return;
  const lines = await search(fen, 16);
  const [best, second] = lines;
  let category, solution, difficulty;
  if (best.scoreType === 'mate' && best.score > 0) {
    const n = best.score;
    if (n > 3) return;
    if (second.scoreType === 'mate' && second.score > 0 && second.score <= n) return; // ambiguous
    category = `Mate in ${n}`;
    solution = best.pv.slice(0, 2 * n - 1);
    if (solution.length !== 2 * n - 1) return;
    // Every solver move before the last must be the only fastest mate.
    let f = fen;
    for (let i = 0; i < solution.length; i++) {
      if (i % 2 === 0 && i > 0 && i < solution.length - 1) {
        const l = await search(f, 14);
        if (l[1] && l[1].scoreType === 'mate' && l[1].score > 0 && l[1].score <= l[0].score) return;
        if (l[0].pv[0] !== solution[i]) return;
      }
      f = playUci(f, solution[i])?.game.fen();
      if (!f) return;
    }
    if (!new Chess(f).isCheckmate()) return;
    difficulty = n === 1 ? 'Easy' : n === 2 ? 'Medium' : 'Hard';
  } else {
    if (!(cp(best) >= 180 && cp(best) - cp(second) >= 180 && cp(second) <= 150)) return;
    const motifs = detectMotifs(fen, best.pv[0], best.pv).map((m) => m.id);
    const gain = materialSwing(fen, best.pv, 6);
    const map = { deflection: 'Deflection', skewer: 'Skewer', discovered: 'Discovered Attack', pin: 'Pin', removal: 'Removal of Defender', fork: 'Fork', sacrifice: 'Sacrifice' };
    const id = Object.keys(map).find((k) => motifs.includes(k));
    if (!id || (id !== 'sacrifice' && gain < 2)) return;
    category = map[id];
    // Solver moves stay in the puzzle only while they are clearly unique.
    solution = [best.pv[0]];
    let f = playUci(fen, best.pv[0]).game.fen();
    for (let i = 1; i + 1 < Math.min(best.pv.length, 5); i += 2) {
      const after = playUci(f, best.pv[i]);
      if (!after) break;
      const l = await search(after.game.fen(), 14);
      if (l.length < 2 || cp(l[0]) - cp(l[1]) < 180) break;
      solution.push(best.pv[i], l[0].pv[0]);
      f = playUci(after.game.fen(), l[0].pv[0]).game.fen();
      if (id !== 'deflection' && solution.length >= 3) break;
    }
    if (id === 'deflection' && solution.length < 3) return;
    difficulty = solution.length === 1 ? (id === 'sacrifice' ? 'Hard' : 'Easy') : solution.length === 3 ? 'Medium' : 'Hard';
  }
  if ((count[category] || 0) >= (LIMITS[category] || 8)) return;
  count[category] = (count[category] || 0) + 1;
  puzzles.push({ id: `p-${seed}-${puzzles.length}`, fen, solution, category, difficulty });
  writeFileSync(out, JSON.stringify(puzzles));
}

send('uci'); send('setoption name Hash value 64');
const end = Date.now() + Number(minutes) * 60000;
while (Date.now() < end) {
  const game = new Chess();
  const skill = 1 + Math.floor(random() * 5);
  for (let ply = 0; ply < 140 && !game.isGameOver() && Date.now() < end; ply++) {
    let uci;
    if (ply < 6 || random() < 0.12) { const m = game.moves({ verbose: true }); const x = m[Math.floor(random() * m.length)]; uci = x.from + x.to + (x.promotion || ''); }
    else {
      const lines = await search(game.fen(), skill, 3);
      const pool = lines.filter((l) => cp(lines[0]) - cp(l) < 120);
      uci = (pool[Math.floor(random() * pool.length)] || lines[0]).pv[0];
    }
    playUci(game.fen(), uci) && game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const key = game.fen().split(' ').slice(0, 2).join(' ');
    if (ply > 8 && !game.isGameOver() && !seen.has(key)) { seen.add(key); await tryPuzzle(game.fen()); }
  }
  console.log(JSON.stringify(count));
}
process.exit(0);
