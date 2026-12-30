import { engine } from '../engine/engine.js';
import { Board, playSound } from '../board/board.js';
import { evalBar, moveList, navButtons, arrowKeys, treeGo } from '../board/widgets.js';
import { GameTree, gameResult, uciToMove } from '../core/gametree.js';
import { h, clear, toast, modal, field, select, numberInput, download, pickFile, uid, add, fill } from '../core/util.js';
import { engineStatus, reportError } from '../core/engineui.js';
import { getSettings, setSetting } from '../settings/settings.js';
import { loadOpenings, identify } from '../openings/db.js';
import { dbPut } from '../storage/db.js';
import { toWhite, formatScore, CLASSES } from './classify.js';
import { reviewGame } from './review.js';
import { pvToSan, numberedLine } from '../coach/tactics.js';
import { explainMove } from '../coach/explain.js';
import { session } from '../core/session.js';

export function mount(root) {
  const fail = reportError(toast);
  let tree = session.analysisTree || new GameTree();
  let review = session.analysisReview || null;
  let live = getSettings().engine.autoAnalyze;
  let abort = null, openingsDb = null, alive = true;

  const bar = evalBar();
  const boardBox = h('div', { class: 'board-col' });
  const linesEl = h('div', { class: 'engine-lines' });
  const openingEl = h('div', { class: 'opening-name' });
  const moveInfo = h('div', { class: 'card move-info' });
  const summaryEl = h('div');
  const status = engineStatus();
  const moves = moveList(tree, (n) => { tree.current = n; update(); });
  const liveBtn = h('button', { class: 'btn', onclick: () => { live = !live; update(); } });
  const reviewBtn = h('button', { class: 'btn primary', onclick: () => (abort ? abort.abort() : runReview()) }, 'Review game');

  const board = new Board(h('div'), { onMove: (m) => {
    const n = tree.add(m);
    if (n) { playSound(n.move.captured ? 'capture' : 'move'); update(); }
  } });
  boardBox.append(h('div', { class: 'board-row' }, bar.el, board.wrap), navButtons((w) => { treeGo(tree, w); update(); }, board), openingEl);

  const PRESETS = [
    ['Fastest', { movetime: 500, depth: 10, multipv: 1, reviewDepth: 8 }],
    ['Fast', { movetime: 1000, depth: 12, multipv: 1, reviewDepth: 10 }],
    ['Medium', { movetime: 1500, depth: 14, multipv: 2, reviewDepth: 11 }],
    ['Good (Recommended)', { movetime: 2000, depth: 15, multipv: 2, reviewDepth: 12 }],
    ['Great (Takes Longer)', { movetime: 5000, depth: 20, multipv: 3, reviewDepth: 16 }],
    ['Best', { movetime: 15000, depth: 24, multipv: 3, reviewDepth: 20 }],
  ];
  const controlsBody = h('div');
  const controls = () => { renderControls(); return h('details', { class: 'card' }, h('summary', {}, 'Analysis controls'), controlsBody); };
  function renderControls() {
    const s = getSettings().analysis;
    const change = (k, v) => { setSetting('analysis', k, v); renderControls(); if (k !== 'reviewDepth') update(); };
    const active = (p) => s.mode === 'time' && Object.entries(p).every(([k, v]) => s[k] === v);
    const apply = (p) => {
      for (const [k, v] of Object.entries({ mode: 'time', ...p })) setSetting('analysis', k, v);
      renderControls(); update();
    };
    fill(controlsBody,
      h('p', { class: 'muted small' }, 'Config'),
      h('div', { class: 'row wrap', role: 'group', 'aria-label': 'Config' }, PRESETS.map(([name, p]) =>
        h('button', { class: `btn small ${active(p) ? 'primary' : ''}`, 'aria-pressed': String(active(p)), onclick: () => apply(p) }, name))),
      h('div', { class: 'grid2' },
        field('Limit', select([['depth', 'Depth'], ['time', 'Time'], ['infinite', 'Until stopped']], s.mode, (v) => change('mode', v))),
        field('Depth', numberInput(s.depth, 4, 40, (v) => change('depth', v))),
        field('Time (ms)', numberInput(s.movetime, 200, 120000, (v) => change('movetime', v), 100)),
        field('Engine lines (MultiPV)', numberInput(s.multipv, 1, 5, (v) => change('multipv', v))),
        field('Review depth', numberInput(s.reviewDepth, 8, 30, (v) => change('reviewDepth', v)))));
  }

  root.append(h('div', { class: 'layout' }, boardBox,
    h('div', { class: 'side' },
      h('div', { class: 'row wrap' }, liveBtn, reviewBtn,
        h('button', { class: 'btn', onclick: importDialog }, 'Import'),
        h('button', { class: 'btn', onclick: exportDialog }, 'Export'),
        h('button', { class: 'btn', onclick: () => load(new GameTree()) }, 'New')),
      status.el, linesEl, moves.el, moveInfo, summaryEl, controls())));

  function load(next) {
    abort?.abort();
    tree = next; review = null; moves.setTree(tree); update(); renderSummary();
  }

  function importDialog() {
    const area = h('textarea', { rows: 8, placeholder: 'Paste a PGN or a FEN here' });
    const apply = (text) => {
      const t = (text || '').trim();
      try {
        const next = /^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+\s/.test(t) ? new GameTree(t) : GameTree.fromPGN(t);
        load(next);
        if (getSettings().analysis.autoReview && next.mainline().length) runReview();
        return true;
      } catch (e) { toast(e.message, 'error'); return false; }
    };
    modal('Import PGN or FEN', h('div', {}, area,
      h('button', { class: 'btn', onclick: async () => { const t = await pickFile('.pgn,.fen,.txt'); if (t) area.value = t; } }, 'Choose file…')),
    [{ label: 'Cancel' }, { label: 'Load', class: 'primary', onClick: () => apply(area.value) }]);
  }
  function exportDialog() {
    const pgn = tree.toPGN();
    modal('Export', h('div', {}, field('FEN of current position', h('input', { readonly: true, value: tree.current.fen, onclick: (e) => e.target.select() })),
      field('PGN', h('textarea', { readonly: true, rows: 8 }, pgn))), [
      { label: 'Close' },
      { label: 'Save to history', onClick: async () => { await dbPut('games', { id: uid(), date: new Date().toISOString(), title: `${tree.headers.White || 'White'} – ${tree.headers.Black || 'Black'}`, pgn, source: 'analysis' }); toast('Saved to history.'); } },
      { label: 'Download PGN', class: 'primary', onClick: () => download('chessmango-game.pgn', pgn) },
    ]);
  }

  async function runReview() {
    const controller = (abort = new AbortController());
    reviewBtn.textContent = 'Stop review';
    const progress = h('progress', { max: 1, value: 0 });
    fill(summaryEl, h('div', { class: 'card' }, 'Reviewing every move with Stockfish…', progress));
    const reviewed = tree;
    try {
      openingsDb ||= await loadOpenings().catch(() => null);
      const fens = reviewed.mainline().map((n) => n.fen);
      const book = openingsDb && reviewed.isStandardStart ? identify(openingsDb, fens) : null;
      controller.signal.addEventListener('abort', () => engine.stop());
      const result = await reviewGame(reviewed, { depth: getSettings().analysis.reviewDepth, signal: controller.signal,
        bookPlies: book?.ply || 0, onProgress: (d, t) => { progress.value = d / t; } });
      if (reviewed !== tree || !alive) return;
      review = result;
      if (getSettings().analysis.classify) review.moves.forEach((m) => { m.node.tag = m.cls.kind; m.node.glyph = CLASSES[m.cls.kind].glyph; });
    } catch (e) { fail(e); } finally {
      if (abort === controller) { abort = null; reviewBtn.textContent = 'Review game'; }
      if (alive) { renderSummary(); update(); }
    }
  }

  function renderSummary() {
    clear(summaryEl);
    if (!review) return;
    const row = (kind) => h('tr', {}, h('td', {}, review.counts.w[kind] || 0), h('th', { class: `tag-${kind}` }, CLASSES[kind].label), h('td', {}, review.counts.b[kind] || 0));
    const jump = (m) => { tree.current = m.node; update(); };
    const missed = review.moves.filter((m) => m.missed.length);
    add(summaryEl, h('div', { class: 'card' },
      h('h3', {}, 'Game summary'),
      h('div', { class: 'accuracy' }, ['w', 'b'].map((c) => h('div', {}, h('strong', {}, review.accuracy[c] ?? '–'), h('small', {}, `${c === 'w' ? 'White' : 'Black'} accuracy %`)))),
      getSettings().analysis.classify ? h('table', { class: 'counts' }, Object.keys(CLASSES).map(row)) : null,
      h('h4', {}, 'Critical moments'),
      review.critical.length ? review.critical.map((m) => h('button', { class: 'list-item', onclick: () => jump(m) },
        `${Math.ceil(m.ply / 2)}${m.move.color === 'w' ? '.' : '…'} ${m.node.san} — ${CLASSES[m.cls.kind].label} (${formatScore(m.before)} → ${formatScore(m.after)})`)) : h('p', { class: 'muted' }, 'No large swings.'),
      missed.length ? [h('h4', {}, 'Missed tactics'), missed.map((m) => h('button', { class: 'list-item', onclick: () => jump(m) },
        `Move ${Math.ceil(m.ply / 2)}: ${pvToSan(m.fenBefore, [m.bestUci])[0]} — ${m.missed[0].text}`))] : null,
      h('button', { class: 'btn', onclick: () => { session.analysisTree = tree; location.hash = '#coach/review'; } }, 'Study this game with the Coach')));
  }

  const perspective = () => getSettings().analysis.perspective;
  const shown = (score) => {
    if (perspective() === 'white' || tree.current.fen.split(' ')[1] === 'w') return formatScore(score);
    return formatScore({ type: score.type, value: -score.value });
  };

  function renderLines(lines, fen) {
    const set = getSettings();
    clear(linesEl);
    if (!set.analysis.showLines) return;
    for (const l of lines) {
      const score = toWhite(l, fen);
      linesEl.append(h('button', { class: 'line', title: 'Play this move', onclick: () => { if (tree.add(l.pv[0])) update(); } },
        h('strong', {}, shown(score)), h('span', {}, numberedLine(fen, pvToSan(fen, l.pv, 10)))));
    }
    if (lines[0]) linesEl.append(h('div', { class: 'muted small' }, `Depth ${lines[0].depth}${set.engine.showNps && lines[0].nps ? ` · ${(lines[0].nps / 1000).toFixed(0)}k nodes/s` : ''}`));
  }

  function update() {
    if (!alive) return;
    session.analysisTree = tree; session.analysisReview = review;
    const set = getSettings();
    const node = tree.current, fen = node.fen;
    const entry = review?.moves.find((m) => m.node === node);
    board.set(fen, { lastMove: node.move, marks: entry ? { [node.move.to]: entry.cls.kind } : {} });
    bar.el.hidden = !set.engine.evalBar;
    moves.render();
    liveBtn.textContent = live ? '⏸ Stop engine' : '▶ Start engine';

    clear(moveInfo);
    moveInfo.hidden = !entry || !set.analysis.classify;
    if (entry) {
      const ex = explainMove(entry);
      add(moveInfo, h('h4', { class: `tag-${entry.cls.kind}` }, `${CLASSES[entry.cls.kind].label}: ${node.san}`), h('p', {}, ex.summary),
        h('ul', {}, ex.points.map((p) => h('li', {}, p))), ex.lines.map((l) => h('p', { class: 'small' }, h('b', {}, `${l.label}: `), l.text)));
    }
    if (openingsDb && tree.isStandardStart) {
      const o = identify(openingsDb, tree.path().map((n) => n.fen));
      openingEl.textContent = o ? `${o.eco} · ${o.name}` : '';
    } else openingEl.textContent = '';

    const end = gameResult(tree.chessAt());
    bar.set(entry ? entry.after : null, board.orientation === 'b');
    if (abort) return;
    if (end.over) {
      engine.stop(); renderLines([], fen);
      linesEl.append(h('p', {}, `${end.reason} · ${end.result}`));
      if (end.reason === 'Checkmate') bar.set({ type: 'mate', value: end.result === '1-0' ? 0 : -0 }, board.orientation === 'b');
      return;
    }
    if (!live || (set.engine.stopWhenHidden && document.hidden)) { engine.stop(); if (!live) clear(linesEl); return; }
    const a = set.analysis;
    const limit = a.mode === 'depth' ? { depth: a.depth } : a.mode === 'time' ? { movetime: a.movetime } : { infinite: true };
    clear(linesEl);
    engine.search({ fen: tree.startFen, moves: tree.path().map((n) => n.uci), multipv: a.multipv, ...limit,
      onInfo: (_, lines) => {
        if (tree.current !== node || !alive) return;
        renderLines(lines, fen);
        bar.set(toWhite(lines[0], fen), board.orientation === 'b');
        if (set.engine.arrows && set.board.userArrows !== undefined) board.setArrows([{ ...uciToMove(lines[0].pv[0]), kind: 'best' }]);
      } }).catch(fail);
  }

  const offKeys = arrowKeys((w) => { treeGo(tree, w); update(); });
  const onVisible = () => { if (getSettings().engine.stopWhenHidden) { if (document.hidden) { if (!abort) engine.stop(); } else update(); } };
  document.addEventListener('visibilitychange', onVisible);
  loadOpenings().then((db) => { openingsDb = db; if (alive && !abort) update(); }).catch(() => {});
  renderSummary();
  update();

  return () => {
    alive = false; abort?.abort(); engine.stop(); offKeys(); status.destroy(); board.destroy();
    document.removeEventListener('visibilitychange', onVisible);
  };
}
