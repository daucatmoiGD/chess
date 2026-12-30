import { engine, availableBuilds, BUILDS } from '../engine/engine.js';
import { detectCapabilities } from '../engine/capabilities.js';
import { isFullDownloaded, downloadFull, deleteEngineCache } from '../engine/assets.js';
import { h, clear, toast, field, select, numberInput, toggle, download, pickFile, confirmBox, fill } from '../core/util.js';
import { reportError } from '../core/engineui.js';
import { getSettings, setSetting, resetSection } from './settings.js';
import { STORES, dbAll, dbClear, exportAll, importAll } from '../storage/db.js';
import { importCustom } from '../openings/store.js';
import { LEVELS, STYLES, styleAllowed } from '../bot/levels.js';
import { offline } from '../core/offline.js';
import { VERSION } from '../core/version.js';

export function mount(root) {
  const fail = reportError(toast);
  let alive = true;
  const caps = detectCapabilities();
  const page = h('div', { class: 'settings' });
  root.append(page);
  const card = (title, ...c) => h('section', { class: 'card' }, h('h2', {}, title), ...c);
  const sel = (sec, key, label, options, hint) => field(label, select(options, getSettings()[sec][key], (v) => { setSetting(sec, key, typeof getSettings()[sec][key] === 'number' ? Number(v) : v); render(); }), hint);
  const num = (sec, key, label, min, max, step, hint) => field(label, numberInput(getSettings()[sec][key], min, max, (v) => setSetting(sec, key, v), step), hint);
  const chk = (sec, key, label) => toggle(label, getSettings()[sec][key], (v) => setSetting(sec, key, v));
  const btn = (label, fn, cls = '') => h('button', { class: `btn ${cls}`, onclick: () => Promise.resolve(fn()).catch(fail) }, label);

  const offlineBox = h('div'), engineOut = h('p', { class: 'small' });

  async function refreshOffline() {
    const [full, info] = await Promise.all([isFullDownloaded().catch(() => false), offline.status()]);
    if (!alive) return;
    fill(offlineBox, h('ul', {},
      h('li', {}, `Connection: ${navigator.onLine ? 'online' : 'offline'}`),
      h('li', {}, `App cache: ${info.supported ? (info.files ? `${info.files} files stored (${info.ready ? 'ready for offline use' : 'incomplete'})` : 'not cached yet') : 'service worker not available'}`),
      h('li', {}, `Full engine (~95 MB): ${full ? 'downloaded' : caps.threads ? 'not downloaded' : 'not supported on this browser'}`),
      info.usage !== null ? h('li', {}, `Storage used: ${(info.usage / 1048576).toFixed(1)} MB${info.quota ? ` of ${(info.quota / 1048576).toFixed(0)} MB available` : ''}`) : null));
  }

  function render() {
    const s = getSettings(), builds = availableBuilds(caps), botStyled = styleAllowed(s.bot);
    const progress = h('progress', { max: 1, value: 0, hidden: true });
    fill(page, 
      h('h1', {}, 'Settings'),
      card('Appearance',
        sel('appearance', 'theme', 'Theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]),
        sel('appearance', 'boardTheme', 'Board colours', [['graphite', 'Graphite'], ['mango', 'Mango'], ['green', 'Green'], ['wood', 'Wood'], ['blue', 'Blue']]),
        sel('appearance', 'pieceSet', 'Piece style', [['cburnett', 'Classic (Cburnett)'], ['glyph', 'Flat symbols'], ['letters', 'Letters']]),
        num('appearance', 'uiScale', 'UI scale (%)', 80, 130, 5),
        chk('appearance', 'coordinates', 'Board coordinates'), chk('appearance', 'legalDots', 'Legal move indicators'),
        chk('appearance', 'lastMove', 'Highlight last move'), chk('appearance', 'animations', 'Animations'), chk('appearance', 'sound', 'Sound')),
      card('Board',
        num('board', 'size', 'Maximum board size (px)', 320, 800, 20),
        sel('board', 'inputMode', 'Moving pieces', [['both', 'Drag or click'], ['click', 'Click only'], ['drag', 'Drag only']]),
        chk('board', 'highlights', 'Square highlights (last move, check)'), chk('board', 'userArrows', 'Draw arrows with right mouse drag')),
      card('Engine',
        h('p', { class: 'muted small' }, `Detected: WebAssembly ${caps.wasm ? '✓' : '✗'} · SIMD ${caps.simd ? '✓' : '✗'} · multithreading ${caps.threads ? '✓' : '✗ (needs cross-origin isolation)'} · ${caps.cores} logical cores. Stockfish 19 always evaluates with NNUE, and SIMD is used automatically by the WASM builds.`),
        sel('engine', 'build', 'Stockfish version', [['auto', 'Automatic (full if downloaded)'], ...builds.map((b) => [b, BUILDS[b].label])]),
        caps.threads ? num('engine', 'threads', 'Threads', 1, caps.cores, 1) : null,
        sel('engine', 'hash', 'Hash (MB)', [16, 32, 64, 128, 256, 512].filter((n) => !caps.deviceMemory || n <= caps.deviceMemory * 128).map((n) => [String(n), `${n}`])),
        chk('engine', 'autoAnalyze', 'Start analysis automatically'), chk('engine', 'evalBar', 'Evaluation bar'), chk('engine', 'showNps', 'Show nodes per second'),
        chk('engine', 'arrows', 'Best-move arrow'), chk('engine', 'stopWhenHidden', 'Stop analysis when the tab is hidden'),
        h('div', { class: 'row wrap' },
          btn('Test engine', async () => {
            engineOut.textContent = 'Testing…';
            try {
              const t = performance.now();
              const r = await engine.search({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', movetime: 1000 });
              const i = engine.info(), l = r.lines[0];
              engineOut.textContent = `✓ ${i.name} · ${i.label} · ${i.threads} thread(s) · depth ${l.depth} · ${Math.round((l.nps || 0) / 1000)}k nodes/s · best ${r.bestmove} · ${Math.round(performance.now() - t)} ms`;
            } catch (e) { engineOut.textContent = `✗ ${e.message}`; }
          }),
          btn('Reset engine settings', () => { resetSection('engine'); engine.shutdown(); render(); }),
          btn('Clear engine cache', async () => { engine.shutdown(); await deleteEngineCache(); toast('Downloaded engine removed.'); refreshOffline(); })),
        engineOut),
      card('Analysis',
        sel('analysis', 'mode', 'Analysis mode', [['depth', 'Fixed depth'], ['time', 'Fixed time'], ['infinite', 'Until stopped']]),
        num('analysis', 'multipv', 'MultiPV', 1, 5, 1), num('analysis', 'depth', 'Depth', 4, 40, 1), num('analysis', 'movetime', 'Search time (ms)', 200, 120000, 100),
        num('analysis', 'reviewDepth', 'Game review depth', 8, 30, 1),
        sel('analysis', 'perspective', 'Evaluation perspective', [['white', 'Always White'], ['mover', 'Side to move']]),
        chk('analysis', 'showLines', 'Show engine lines'), chk('analysis', 'autoReview', 'Review games automatically on import'), chk('analysis', 'classify', 'Move classification')),
      card('Bot',
        sel('bot', 'level', 'Difficulty', LEVELS.map((l, i) => [String(i), `${l.name} — ${l.detail}`])),
        chk('bot', 'custom', 'Use a custom target Elo instead'),
        num('bot', 'elo', 'Target Elo (UCI_Elo)', 1320, 3190, 10), num('bot', 'thinkTime', 'Thinking time (ms)', 100, 30000, 100), num('bot', 'depth', 'Search depth', 1, 30, 1),
        botStyled ? [sel('bot', 'style', 'Playing style', Object.entries(STYLES)), num('bot', 'variety', 'Randomness: variety (centipawns)', 0, 80, 5)]
          : h('p', { class: 'muted small' }, 'Playing style and randomness are unavailable while a UCI_Elo limit is active.')),
      card('Data & storage',
        h('div', { class: 'row wrap' },
          btn('Export all data', async () => download('chessmango-backup.json', JSON.stringify(await exportAll(), null, 2), 'application/json')),
          btn('Import all data', async () => { const t = await pickFile('.json'); if (!t) return; toast(`Imported ${await importAll(JSON.parse(t))} item(s).`); render(); }),
          btn('Export custom openings', async () => download('chessmango-openings.json', JSON.stringify({ openings: await dbAll('openings') }, null, 2), 'application/json')),
          btn('Import custom openings', async () => { const t = await pickFile('.json'); if (t) toast(`Imported ${await importCustom(JSON.parse(t))} opening(s).`); }),
          btn('Export game history (PGN)', async () => { const g = await dbAll('games'); if (!g.length) return toast('No games saved yet.'); download('chessmango-games.pgn', g.map((x) => x.pgn).join('\n')); })),
        h('h3', {}, 'Delete'),
        h('div', { class: 'row wrap' },
          btn('Clear history', async () => { if (await confirmBox('Clear history', 'Delete all saved games?', 'Delete')) { await dbClear('games'); toast('History cleared.'); } }, 'danger'),
          btn('Clear local storage', async () => { if (await confirmBox('Clear local storage', 'Reset all settings to defaults?', 'Clear')) { localStorage.clear(); location.reload(); } }, 'danger'),
          btn('Clear IndexedDB', async () => { if (await confirmBox('Clear IndexedDB', 'Delete openings, games, exercises and puzzle progress? Export first if you want to keep them.', 'Delete all')) { for (const x of STORES) await dbClear(x); toast('Database cleared.'); } }, 'danger'),
          btn('Full reset', async () => {
            if (!await confirmBox('Full reset', 'Delete ALL ChessMango data, settings and caches on this device?', 'Reset everything')) return;
            engine.shutdown(); for (const x of STORES) await dbClear(x); localStorage.clear(); await offline.clear(); await deleteEngineCache(); location.reload();
          }, 'danger'))),
      card('Offline & performance', offlineBox, progress,
        h('div', { class: 'row wrap' },
          offline.installPrompt ? btn('Install app', async () => { await offline.install(); render(); }, 'primary') : null,
          caps.threads ? btn('Download full engine', async () => {
            progress.hidden = false;
            await downloadFull((p) => { progress.value = p; });
            await navigator.storage?.persist?.();
            progress.hidden = true; engine.shutdown(); toast('Full NNUE engine ready.'); refreshOffline();
          }, 'primary') : null,
          btn('Preload engine', async () => { await engine.ensure(); toast(`Loaded: ${engine.info().label}`); refreshOffline(); }),
          btn('Preload opening database', async () => { await offline.preload(['data/openings.json', 'data/openings-info.json']); toast('Opening database stored.'); refreshOffline(); }),
          btn('Clear cache', async () => { if (await confirmBox('Clear cache', 'Remove cached app files? Your data is kept; offline use needs one online visit afterwards.', 'Clear')) { await offline.clear(); toast('Cache cleared.'); refreshOffline(); } })),
        offline.installPrompt ? null : h('p', { class: 'muted small' }, 'To install: use the browser’s “Install app” or “Add to Home Screen” menu item (not offered by every browser, or already installed).')),
      card('About',
        h('p', {}, `ChessMango ${VERSION} · Stockfish 19 (stockfish.js 19.0.2)`),
        h('ul', {},
          h('li', {}, 'Stockfish © the Stockfish developers; WASM port by Nathan Rugg / Chess.com — ', h('a', { href: 'licenses/GPL-3.0.txt', target: '_blank' }, 'GPL-3.0'), ' · ', h('a', { href: 'https://github.com/nmrugg/stockfish.js', rel: 'noopener' }, 'source code')),
          h('li', {}, 'chess.js © Jeff Hlywa — ', h('a', { href: 'licenses/chess.js-LICENSE.txt', target: '_blank' }, 'BSD-2-Clause')),
          h('li', {}, 'Cburnett pieces by Colin M.L. Burnett — CC BY-SA 3.0 / GPL'),
          h('li', {}, 'Nunito font — ', h('a', { href: 'licenses/Nunito-OFL.txt', target: '_blank' }, 'SIL Open Font License')),
          h('li', {}, 'Opening names and lines: lichess-org/chess-openings — CC0'),
          h('li', {}, 'Puzzles: generated from engine games and verified with Stockfish for ChessMango'))));
    refreshOffline().catch(() => {});
  }
  const off = () => render();
  addEventListener('install-available', off);
  render();
  return () => { alive = false; engine.stop(); removeEventListener('install-available', off); };
}
