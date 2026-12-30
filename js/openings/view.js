import { engine } from '../engine/engine.js';
import { Board, playSound } from '../board/board.js';
import { moveList, navButtons, arrowKeys, treeGo } from '../board/widgets.js';
import { GameTree } from '../core/gametree.js';
import { h, clear, toast, field, select, download, pickFile, confirmBox, uid, add, fill } from '../core/util.js';
import { engineStatus, reportError } from '../core/engineui.js';
import { getSettings } from '../settings/settings.js';
import { dbAll, dbGet, dbPut, dbDelete } from '../storage/db.js';
import { session } from '../core/session.js';
import { toWhite, formatScore } from '../analysis/classify.js';
import { pvToSan, numberedLine } from '../coach/tactics.js';
import { loadOpenings, searchOpenings, continuations, identify, guideFor, CATEGORIES } from './db.js';
import { community } from './community.js';
import { makeRecord, validateRecord, statusFromEvaluation, listCustom, importCustom } from './store.js';

export function mount(root, param) {
  const fail = reportError(toast);
  let alive = true, db = null, tree = new GameTree(), editing = null;
  let tab = ['explorer', 'custom', 'users', 'community'].includes(param) ? param : 'explorer';
  const board = new Board(h('div'), { onMove: (m) => { const n = tree.add(m); if (n) { playSound(n.move.captured ? 'capture' : 'move'); refresh(); } } });
  const content = h('div');
  const moves = moveList(tree, (n) => { tree.current = n; refresh(); });
  const tabs = h('div', { class: 'tabs' });
  root.append(h('div', { class: 'layout' }, h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, board.wrap), navButtons((w) => { treeGo(tree, w); refresh(); }, board), moves.el),
    h('div', { class: 'side' }, tabs, content)));

  function refresh() {
    board.set(tree.current.fen, { lastMove: tree.current.move });
    moves.render();
    if (tab === 'explorer') renderExplorer();
  }
  function setTree(t) { tree = t; moves.setTree(tree); refresh(); }
  function setTab(name) {
    tab = name; engine.stop();
    fill(tabs, ...[['explorer', 'Opening database'], ['custom', 'My openings'], ['users', "Users' database"], ['community', 'Community']].map(([id, label]) =>
      h('button', { class: `tab ${id === tab ? 'active' : ''}`, onclick: () => setTab(id) }, label)));
    clear(content);
    if (tab === 'explorer') initExplorer();
    else if (tab === 'custom') renderCustom().catch(fail);
    else if (tab === 'users') renderUsers().catch(fail);
    else renderCommunity().catch(fail);
  }

  // ---------- Explorer ----------
  let results, nextBox, infoBox, query = '', category = '';
  async function initExplorer() {
    content.append(h('p', {}, 'Loading openings…'));
    try { db ||= await loadOpenings(); } catch (e) { fill(content, h('p', { class: 'error' }, e.message)); return; }
    if (!alive || tab !== 'explorer') return;
    results = h('div', { class: 'scroll-list' }); nextBox = h('div', { class: 'card' }); infoBox = h('div', { class: 'card' });
    fill(content, h('div', { class: 'card' },
      h('input', { type: 'search', placeholder: 'Search name, ECO (e.g. C50) or moves (1. e4 c5)', value: query, oninput: (e) => { query = e.target.value; renderResults(); } }),
      select([['', 'All categories'], ...CATEGORIES.map((c) => [c, c])], category, (v) => { category = v; renderResults(); }), results), nextBox, infoBox);
    renderResults(); refresh();
  }
  function renderResults() {
    const found = searchOpenings(db, query, category);
    fill(results, ...found.slice(0, 80).map((o) => h('button', { class: 'list-item', onclick: () => {
      const t = new GameTree(); let node = t.root;
      for (const san of o.moves.split(' ')) node = t.add(san, node);
      setTree(t);
      infoBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } }, h('b', {}, o.eco), ` ${o.name}`)));
    results.append(h('p', { class: 'muted small' }, `${found.length} line(s)${found.length > 80 ? ', showing the first 80' : ''}`));
  }
  function renderExplorer() {
    if (!db || !nextBox) return;
    const sans = tree.path().map((n) => n.san);
    const cont = tree.isStandardStart ? continuations(db, sans) : [];
    fill(nextBox, h('h3', {}, 'Continuations'), cont.length ? h('table', { class: 'explorer' }, cont.slice(0, 14).map((c) =>
      h('tr', { onclick: () => { if (tree.add(c.san)) refresh(); }, tabindex: '0', onkeydown: (e) => e.key === 'Enter' && tree.add(c.san) && refresh() },
        h('th', {}, c.san), h('td', {}, `${c.eco} ${c.name}`), h('td', { class: 'muted' }, `${c.lines}`)))) : h('p', { class: 'muted' }, 'End of the database lines.'));
    const o = identify(db, tree.path().map((n) => n.fen));
    clear(infoBox);
    if (!o) { add(infoBox, h('p', { class: 'muted' }, 'Play moves or search to open a variation.')); return; }
    const g = guideFor(db, o.name);
    const family = o.name.split(':')[0];
    const variations = db.all.filter((x) => x.name.startsWith(`${family}:`));
    add(infoBox, h('h3', {}, `${o.eco} · ${o.name}`), h('p', { class: 'muted small' }, `${o.category}${/gambit/i.test(o.name) ? ' · Gambit' : ''}`), h('p', {}, h('b', {}, 'Line: '), o.moves));
    if (g) {
      const list = (title, items) => (items?.length ? [h('h4', {}, title), h('ul', {}, items.map((t) => h('li', {}, t)))] : null);
      add(infoBox, h('p', {}, g.description), h('p', {}, h('b', {}, 'Recommended level: '), g.level),
        ...[list('Main ideas', g.ideas), list('Plans', g.plans), list('Advantages', g.pros), list('Disadvantages', g.cons), list('Typical middlegame', g.middlegame)].flat().filter(Boolean));
      if (g.traps?.length) add(infoBox, h('h4', {}, 'Common traps'), ...g.traps.map((t) => h('button', { class: 'list-item', onclick: () => { const tr = GameTree.fromPGN(t.moves); tr.toEnd(); setTree(tr); } }, h('b', {}, t.name), ` — ${t.note}`)));
    } else add(infoBox, h('p', { class: 'muted' }, 'No written guide for this family yet; the moves and names come from the database.'));
    if (variations.length) add(infoBox, h('details', {}, h('summary', {}, `Variations of the ${family} (${variations.length})`), variations.slice(0, 200).map((v) => h('button', { class: 'list-item', onclick: () => {
      const t = new GameTree(); let n = t.root; for (const s of v.moves.split(' ')) n = t.add(s, n); setTree(t);
    } }, v.name.slice(family.length + 2)))));
    add(infoBox, h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => { session.analysisTree = GameTree.fromPGN(tree.toPGN()); session.analysisTree.toEnd(); session.analysisReview = null; location.hash = '#analysis'; } }, 'Analyze'),
      h('button', { class: 'btn', onclick: () => { editing = { name: o.name }; setTab('custom'); } }, 'Copy to my openings')));
  }

  // ---------- Custom openings ----------
  async function renderCustom() {
    const rows = await listCustom();
    if (!alive || tab !== 'custom') return;
    const rec = editing || {};
    const f = { name: h('input', { value: rec.name || '', maxlength: 120 }), author: h('input', { value: rec.author || '' }),
      description: h('textarea', { rows: 3 }, rec.description || ''), side: h('select', {}, h('option', { value: 'w' }, 'White'), h('option', { value: 'b' }, 'Black')) };
    f.side.value = rec.side || 'w';
    let evaluation = rec.evaluation || null, analysis = rec.analysis || null;
    const evalOut = h('div', { class: 'small' });
    const showEval = () => { evalOut.textContent = analysis ? `Stockfish (depth ${analysis.depth}): ${formatScore(evaluation)} after the main line. Continuation: ${analysis.pv}` : 'Not analyzed yet.'; };
    showEval();
    const fields = () => ({ name: f.name.value, author: f.author.value, side: f.side.value, description: f.description.value, evaluation, analysis });
    const analyze = async () => {
      const end = tree.mainline().at(-1);
      if (!end) return toast('Add moves first.', 'error');
      evalOut.textContent = 'Analyzing…';
      const res = await engine.search({ fen: end.fen, depth: getSettings().analysis.reviewDepth });
      if (res.aborted || !res.lines[0]) { showEval(); return; }
      evaluation = toWhite(res.lines[0], end.fen);
      analysis = { depth: res.lines[0].depth, fen: end.fen, pv: numberedLine(end.fen, pvToSan(end.fen, res.lines[0].pv, 8)) };
      showEval();
    };
    const save = async () => {
      if (!f.name.value.trim()) return toast('Give the opening a name.', 'error');
      if (!tree.mainline().length) return toast('Make some moves on the board first.', 'error');
      const old = rec.id ? await dbGet('openings', rec.id) : {};
      const moved = old.variations && old.variations !== tree.toPGN();
      if (moved && analysis?.fen !== tree.mainline().at(-1).fen) { evaluation = null; analysis = null; }
      editing = makeRecord(tree, fields(), old || {});
      await dbPut('openings', editing);
      toast('Opening saved.'); setTab('custom');
    };
    const load = (r) => { editing = r; const t = GameTree.fromPGN(r.variations); setTree(t); setTab('custom'); };
    fill(content, h('div', { class: 'card' },
      h('h3', {}, rec.id ? 'Edit opening' : 'New opening'),
      h('p', { class: 'muted small' }, 'Make moves on the board. Go back and play a different move to add a variation.'),
      field('Name', f.name), field('Author', f.author), field('I play', f.side), field('Description', f.description),
      evalOut,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary', onclick: () => save().catch(fail) }, 'Save'),
        h('button', { class: 'btn', onclick: () => analyze().catch(fail) }, 'Analyze'),
        h('button', { class: 'btn', onclick: () => { if (tree.current.parent) { tree.promote(tree.current); refresh(); } } }, 'Make main line'),
        h('button', { class: 'btn', onclick: () => { if (tree.current.parent) { tree.remove(tree.current); refresh(); } } }, 'Delete move'),
        h('button', { class: 'btn', onclick: () => { editing = null; setTree(new GameTree()); setTab('custom'); } }, 'New'))),
    h('div', { class: 'card' }, h('h3', {}, `Saved (${rows.length})`),
      rows.length ? rows.map((r) => h('div', { class: 'saved' }, h('button', { class: 'list-item', onclick: () => load(r) }, r.name),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn small', onclick: () => load(r) }, 'Edit'),
          h('button', { class: 'btn small', onclick: async () => { await dbPut('openings', { ...r, id: uid(), name: `${r.name} (copy)`, updated: new Date().toISOString() }); setTab('custom'); } }, 'Duplicate'),
          h('button', { class: 'btn small', onclick: () => download(`${r.name.replace(/[^\p{L}\p{N} _-]/gu, '')}.pgn`, r.variations) }, 'PGN'),
          h('button', { class: 'btn small', onclick: () => download(`${r.name.replace(/[^\p{L}\p{N} _-]/gu, '')}.json`, JSON.stringify(r, null, 2), 'application/json') }, 'JSON'),
          h('button', { class: 'btn small', onclick: () => publish(r).catch(fail) }, "Add to Users' database"),
          h('button', { class: 'btn small', onclick: () => share(r).catch(fail) }, 'Share online'),
          h('button', { class: 'btn small danger', onclick: async () => { if (await confirmBox('Delete opening', `Delete "${r.name}"?`, 'Delete')) { await dbDelete('openings', r.id); if (editing?.id === r.id) editing = null; setTab('custom'); } } }, 'Delete'))))
        : h('p', { class: 'muted' }, 'Nothing saved yet.'),
      h('button', { class: 'btn', onclick: async () => {
        const text = await pickFile('.json,application/json');
        if (!text) return;
        try { toast(`Imported ${await importCustom(JSON.parse(text))} opening(s).`); setTab('custom'); } catch (e) { toast(e.message, 'error'); }
      } }, 'Import JSON')));
  }

  // ---------- Users' database ----------
  async function publish(r) {
    const clean = validateRecord(r);
    const old = await dbGet('userdb', clean.id);
    await dbPut('userdb', { ...clean, status: 'pending', views: old?.views || 0 });
    toast('Added as a pending submission. Check it in the Users’ database tab.'); setTab('users');
  }
  let userFilter = 'all';
  const officialBox = () => h('div', { class: 'card' }, h('p', {}, 'Official openings are the built-in, read-only database.'), h('button', { class: 'btn', onclick: () => setTab('explorer') }, 'Open official openings'));
  async function renderUsers() {
    const all = await dbAll('userdb');
    if (!alive || tab !== 'users') return;
    let rows = all.filter((r) => ['all', 'popular'].includes(userFilter) || r.status === userFilter);
    if (userFilter === 'popular') rows = rows.filter((r) => r.views > 0).sort((a, b) => b.views - a.views);
    const check = async (r) => {
      toast('Checking with Stockfish…');
      const clean = validateRecord(r);
      const t = GameTree.fromPGN(clean.variations); t.toEnd();
      const res = await engine.search({ fen: t.current.fen, depth: getSettings().analysis.reviewDepth });
      if (res.aborted) return;
      const score = res.lines[0] ? toWhite(res.lines[0], t.current.fen) : { type: 'cp', value: 0 };
      await dbPut('userdb', { ...r, evaluation: score, status: statusFromEvaluation(score, r.side) });
      setTab('users');
    };
    fill(content, h('div', { class: 'card' },
      h('p', { class: 'muted small' }, 'This database lives only in your browser. Nothing is uploaded or shared. “Popular” counts how often you open an entry.'),
      select([['all', 'All user openings'], ['official', 'Official openings'], ['pending', 'Pending submissions'], ['experimental', 'Experimental'], ['verified', 'Verified'], ['approved', 'Approved'], ['popular', 'Popular']], userFilter,
        (v) => { userFilter = v; setTab('users'); })),
    userFilter === 'official' ? officialBox() : h('div', { class: 'card' }, rows.length ? rows.map((r) => h('div', { class: 'saved' },
      h('button', { class: 'list-item', onclick: async () => { await dbPut('userdb', { ...r, views: (r.views || 0) + 1 }); setTree(GameTree.fromPGN(r.variations)); setTab('users'); } },
        h('b', {}, r.name), ` · ${r.status}${r.evaluation ? ` · ${formatScore(r.evaluation)}` : ''}${r.views ? ` · opened ${r.views}×` : ''}`),
      h('p', { class: 'small muted' }, r.description),
      h('div', { class: 'row wrap' },
        r.status === 'pending' ? h('button', { class: 'btn small primary', onclick: () => check(r).catch(fail) }, 'Check validity') : null,
        r.status === 'verified' ? h('button', { class: 'btn small primary', onclick: async () => { await dbPut('userdb', { ...r, status: 'approved' }); setTab('users'); } }, 'Approve') : null,
        h('button', { class: 'btn small danger', onclick: async () => { if (await confirmBox('Remove', `Remove "${r.name}" from the Users' database?`, 'Remove')) { await dbDelete('userdb', r.id); setTab('users'); } } }, 'Remove'))))
      : h('p', { class: 'muted' }, 'No entries here. Add one from “My openings”.')));
  }

  // ---------- Community (online, no accounts) ----------
  let password = '', section = 'verified', kind = '';
  const SECTIONS = [['verified', 'Verified'], ['unverified', 'Unverified'], ['experimental', 'Experimental']];
  const KINDS = [['funny', 'Funny openings'], ['useful', 'Useful openings'], ['hope', 'Hope Chess (Crazy gambits)']];
  async function share(r) {
    const clean = validateRecord(r);
    if (!await confirmBox('Share online', `Send "${clean.name}" with its author name and description to the public list? Everyone will see it under Unverified right away.`, 'Share')) return;
    await community('POST', { body: { name: clean.name, author: clean.author, side: clean.side, description: clean.description, pgn: clean.variations } });
    toast('Shared. It is listed under Community → Unverified.');
  }
  async function renderCommunity() {
    fill(content, h('div', { class: 'card' }, h('p', {}, 'Loading community openings…')));
    let rows = [], problem = null;
    try { rows = (await community('GET', { password })).openings; } catch (e) { problem = e.message; if (password) password = ''; }
    if (!alive || tab !== 'community') return;
    const moderate = async (method, r, body) => { await community(method, { id: r.id, body, password }); setTab('community'); };
    let picking = null, query = '';
    const list = h('div');
    const chip = (label, on, fn) => h('button', { class: `btn small ${on ? 'primary' : ''}`, 'aria-pressed': String(on), onclick: fn }, label);
    const filters = h('div');
    const sortButtons = (r) => h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'Move to:'),
      chip('Verified', picking === r.id || r.status === 'verified', () => { picking = picking === r.id ? null : r.id; draw(); }),
      chip('Unverified', r.status === 'unverified', () => moderate('PATCH', r, { status: 'unverified' }).catch(fail)),
      chip('Experimental', r.status === 'experimental', () => moderate('PATCH', r, { status: 'experimental' }).catch(fail)),
      picking === r.id ? h('div', { class: 'row wrap' }, KINDS.map(([id, label]) =>
        chip(label, r.category === id, () => moderate('PATCH', r, { status: 'verified', category: id }).catch(fail)))) : null);
    const draw = () => {
      const count = (s) => rows.filter((r) => r.status === s).length;
      fill(filters,
        h('div', { class: 'row wrap', role: 'group', 'aria-label': 'Section' }, SECTIONS.map(([id, label]) =>
          chip(`${label} (${count(id)})`, section === id, () => { section = id; draw(); }))),
        section === 'verified' ? h('div', { class: 'row wrap', role: 'group', 'aria-label': 'Verified category' }, [['', 'All'], ...KINDS].map(([id, label]) =>
          chip(label, kind === id, () => { kind = id; draw(); }))) : null);
      const shown = rows.filter((r) => r.status === section && (section !== 'verified' || !kind || r.category === kind)
        && `${r.name} ${r.author}`.toLowerCase().includes(query.toLowerCase()));
      fill(list, shown.length ? shown.map((r) => h('div', { class: 'saved' },
        h('button', { class: 'list-item', onclick: () => setTree(GameTree.fromPGN(r.pgn)) }, h('b', {}, r.name),
          ` · ${r.side === 'b' ? 'Black' : 'White'}${r.author ? ` · by ${r.author}` : ''}${r.category ? ` · ${KINDS.find(([id]) => id === r.category)?.[1]}` : ''}`),
        h('p', { class: 'small muted' }, r.description),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn small', onclick: async () => { try { await importCustom({ name: r.name, author: r.author, side: r.side, description: r.description, variations: r.pgn }); toast('Saved to My openings.'); } catch (e) { fail(e); } } }, 'Save to my openings'),
          password ? h('button', { class: 'btn small danger', onclick: async () => { if (await confirmBox('Delete', `Delete "${r.name}" for everyone?`, 'Delete')) moderate('DELETE', r).catch(fail); } }, 'Delete') : null),
        password ? sortButtons(r) : null)) : h('p', { class: 'muted' }, problem ? 'Nothing to show.' : 'Nothing in this section yet.'));
    };
    draw();
    const input = h('input', { type: 'password', placeholder: 'Moderator password', autocomplete: 'current-password' });
    fill(content,
      h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Openings shared by other players. No account needed. To add yours: My openings → Share online.'),
        problem ? h('p', { class: 'error' }, problem) : h('input', { type: 'search', placeholder: 'Search name or author', oninput: (e) => { query = e.target.value; draw(); } }),
        filters),
      h('div', { class: 'card' }, list),
      h('div', { class: 'card' }, h('details', {}, h('summary', {}, password ? 'Moderator mode is on' : 'Moderator'),
        password ? h('button', { class: 'btn', onclick: () => { password = ''; setTab('community'); } }, 'Leave moderator mode')
          : h('form', { class: 'row wrap', onsubmit: (e) => { e.preventDefault(); password = input.value; setTab('community'); } }, input, h('button', { class: 'btn', type: 'submit' }, 'Sign in')))));
  }

  const offKeys = arrowKeys((w) => { treeGo(tree, w); refresh(); });
  const status = engineStatus(); root.querySelector('.side').append(status.el);
  setTab(tab); refresh();
  return () => { alive = false; engine.stop(); offKeys(); status.destroy(); board.destroy(); };
}
