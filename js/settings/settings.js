// Lightweight settings persisted in LocalStorage. Analysis and Bot are deliberately separate.
const KEY = 'chessmango.settings.v1';
const cores = globalThis.navigator?.hardwareConcurrency || 1;

export const DEFAULTS = {
  appearance: { theme: 'dark', boardTheme: 'graphite', pieceSet: 'cburnett', coordinates: true, legalDots: true,
    lastMove: true, animations: true, sound: true, uiScale: 100 },
  engine: { build: 'auto', threads: Math.max(1, Math.min(4, cores - 1)), hash: 64, evalBar: true, showNps: true,
    arrows: true, autoAnalyze: true, stopWhenHidden: true },
  analysis: { mode: 'depth', depth: 18, movetime: 3000, multipv: 3, reviewDepth: 14, autoReview: false,
    classify: true, perspective: 'white', showLines: true },
  bot: { level: 3, custom: false, elo: 1600, thinkTime: 1000, depth: 12, style: 'balanced', variety: 0, color: 'w' },
  coach: { detail: 'detailed', level: 2, color: 'w', speak: false, pauseOnMistake: true, evalBar: true },
  board: { size: 560, inputMode: 'both', highlights: true, userArrows: true },
};

const merge = (base, extra) => {
  const out = {};
  for (const k of Object.keys(base)) {
    const b = base[k], e = extra?.[k];
    out[k] = b && typeof b === 'object' ? merge(b, e) : (typeof e === typeof b ? e : b);
  }
  return out;
};

let current;
export function getSettings() {
  if (!current) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* corrupted or unavailable: use defaults */ }
    current = merge(DEFAULTS, saved);
  }
  return current;
}
export function setSetting(section, key, value) {
  getSettings()[section][key] = value;
  save();
}
export function resetSection(section) { getSettings()[section] = structuredClone(DEFAULTS[section]); save(); }
export function replaceSettings(data) { current = merge(DEFAULTS, data); save(); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode: settings stay in memory */ }
  applyAppearance();
  globalThis.dispatchEvent?.(new CustomEvent('settings-changed'));
}
export function applyAppearance() {
  if (typeof document === 'undefined') return;
  const a = getSettings().appearance;
  const light = a.theme === 'light' || (a.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  const root = document.documentElement;
  root.dataset.theme = light ? 'light' : 'dark';
  root.dataset.board = a.boardTheme;
  root.dataset.anim = a.animations ? 'on' : 'off';
  root.style.fontSize = `${(16 * a.uiScale) / 100}px`;
  root.style.setProperty('--board-size', `${getSettings().board.size}px`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f5f5f5' : '#111113');
}
