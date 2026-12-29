// Custom openings and the local Users' Opening Database.
import { dbAll, dbPut } from '../storage/db.js';
import { GameTree } from '../core/gametree.js';
import { uid } from '../core/util.js';

export function makeRecord(tree, fields, old = {}) {
  return {
    id: old.id || uid(), name: fields.name.trim(), author: fields.author.trim(), side: fields.side,
    startingPosition: tree.startFen, mainLine: tree.mainline().map((n) => n.san),
    variations: tree.toPGN(), // full move tree with variations
    description: fields.description.trim(), evaluation: fields.evaluation ?? null, analysis: fields.analysis ?? null,
    created: old.created || new Date().toISOString(), updated: new Date().toISOString(),
  };
}
/** Validates a record (e.g. from imported JSON) and returns a clean copy. */
export function validateRecord(r) {
  if (!r || typeof r !== 'object' || typeof r.name !== 'string' || !r.name.trim() || typeof r.variations !== 'string') {
    throw new Error('Not a ChessMango opening (name and moves are required).');
  }
  const tree = GameTree.fromPGN(r.variations);
  if (!tree.mainline().length) throw new Error(`"${r.name}" has no moves.`);
  const str = (v) => (typeof v === 'string' ? v : '');
  return { id: str(r.id) || uid(), name: r.name.trim().slice(0, 120), author: str(r.author), side: r.side === 'b' ? 'b' : 'w',
    startingPosition: tree.startFen, mainLine: tree.mainline().map((n) => n.san), variations: tree.toPGN(),
    description: str(r.description), evaluation: r.evaluation?.type ? r.evaluation : null,
    analysis: r.analysis?.pv ? r.analysis : null, created: str(r.created) || new Date().toISOString(), updated: new Date().toISOString() };
}
/** Engine-check outcome: experimental if the chosen side ends clearly worse. */
export function statusFromEvaluation(score, side) {
  if (!score) return 'pending';
  const sign = side === 'w' ? 1 : -1;
  if (score.type === 'mate') return (Object.is(score.value, -0) ? -1 : score.value || 1) * sign > 0 ? 'verified' : 'experimental';
  return score.value * sign >= -100 ? 'verified' : 'experimental';
}
export const listCustom = async () => (await dbAll('openings')).sort((a, b) => b.updated.localeCompare(a.updated));
export async function importCustom(json) {
  const rows = Array.isArray(json) ? json : json.openings || [json];
  const clean = rows.map(validateRecord); // validate everything before writing anything
  for (const r of clean) await dbPut('openings', r);
  return clean.length;
}
