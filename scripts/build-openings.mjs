// Builds data/openings.json from the CC0 lichess-org/chess-openings TSV files.
//   git clone https://github.com/lichess-org/chess-openings && node scripts/build-openings.mjs chess-openings
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from '../vendor/chess.js';

const dir = process.argv[2];
const out = [];
for (const f of 'abcde') {
  for (const row of readFileSync(`${dir}/${f}.tsv`, 'utf8').trim().split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t');
    const game = new Chess();
    const sans = pgn.replace(/\d+\.\s*/g, '').trim().split(/\s+/);
    for (const s of sans) game.move(s);
    out.push([eco, name, game.history().join(' '), game.fen().split(' ').slice(0, 4).join(' ')]);
  }
}
out.sort((a, b) => a[0].localeCompare(b[0]) || a[2].length - b[2].length);
writeFileSync(new URL('../data/openings.json', import.meta.url), JSON.stringify(out));
console.log(out.length, 'openings');
