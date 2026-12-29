// Move classification from engine results. Scores are always from WHITE's point of view:
// {type:'cp'|'mate', value}. Mate value 0 means the side to move is mated (sign = winner).
export function toWhite(line, fen) {
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  return { type: line.scoreType, value: line.score * sign };
}
export function winPercent(score) {
  if (score.type === 'mate') return score.value > 0 || Object.is(score.value, 0) ? 100 : 0;
  const cp = Math.max(-2000, Math.min(2000, score.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
export function formatScore(s) {
  if (!s) return '–';
  if (s.type === 'mate') {
    if (s.value === 0) return Object.is(s.value, -0) ? '0-1' : '1-0';
    return `${s.value > 0 ? '+' : '-'}M${Math.abs(s.value)}`;
  }
  return `${s.value > 0 ? '+' : ''}${(s.value / 100).toFixed(2)}`;
}
export const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

export const CLASSES = {
  brilliant: { label: 'Brilliant', glyph: '!!' }, great: { label: 'Great', glyph: '!' },
  best: { label: 'Best', glyph: '★' }, excellent: { label: 'Excellent', glyph: '' },
  good: { label: 'Good', glyph: '' }, book: { label: 'Book', glyph: '' },
  inaccuracy: { label: 'Inaccuracy', glyph: '?!' }, mistake: { label: 'Mistake', glyph: '?' },
  blunder: { label: 'Blunder', glyph: '??' },
};

/**
 * ctx: {color, before, after, second (score of the 2nd best move before, or null), isBest,
 *       legalCount, sacrifice (bool: material deliberately offered), recapture, book}
 */
export function classifyMove(ctx) {
  const pov = (s) => (ctx.color === 'w' ? winPercent(s) : 100 - winPercent(s));
  const before = pov(ctx.before), after = pov(ctx.after);
  const loss = ctx.isBest ? 0 : Math.max(0, before - after);
  const second = ctx.second ? pov(ctx.second) : null;
  let kind;
  if (loss >= 20) kind = 'blunder';
  else if (loss >= 10) kind = 'mistake';
  else if (loss >= 5) kind = 'inaccuracy';
  else if (ctx.book) kind = 'book';
  else if (ctx.sacrifice && loss < 2 && after >= 45 && ctx.legalCount > 1 && (second === null || second < 90)) kind = 'brilliant';
  else if (ctx.isBest && second !== null && after - second >= 15 && ctx.legalCount > 1 && !ctx.recapture && after >= 35) kind = 'great';
  else if (ctx.isBest) kind = 'best';
  else if (loss < 2) kind = 'excellent';
  else kind = 'good';
  return { kind, loss, before, after };
}
