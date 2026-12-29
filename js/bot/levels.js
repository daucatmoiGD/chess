// Difficulty uses only real engine controls: search depth and UCI_LimitStrength / UCI_Elo.
export const LEVELS = [
  { name: 'Beginner', detail: 'search depth 1', depth: 1 },
  { name: 'Novice', detail: 'search depth 3', depth: 3 },
  { name: 'Casual', detail: 'UCI_Elo 1320 (engine minimum)', elo: 1320 },
  { name: 'Club', detail: 'UCI_Elo 1600', elo: 1600 },
  { name: 'Strong club', detail: 'UCI_Elo 1900', elo: 1900 },
  { name: 'Advanced', detail: 'UCI_Elo 2200', elo: 2200 },
  { name: 'Expert', detail: 'UCI_Elo 2500', elo: 2500 },
  { name: 'Maximum', detail: 'full strength' },
];
export const STYLES = { balanced: 'Balanced', aggressive: 'Aggressive', defensive: 'Defensive', positional: 'Positional', tactical: 'Tactical' };

export function searchPlan(cfg) {
  if (cfg.custom) return { limitElo: cfg.elo, movetime: cfg.thinkTime, depth: cfg.depth };
  const l = LEVELS[cfg.level];
  return { limitElo: l.elo, depth: l.depth ?? (l.elo ? undefined : cfg.depth >= 30 ? undefined : cfg.depth), movetime: cfg.thinkTime };
}
/** Style and variety re-rank the engine's candidates, which would bypass UCI_Elo weakening. */
export const styleAllowed = (cfg) => !searchPlan(cfg).limitElo;
