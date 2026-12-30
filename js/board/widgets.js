import { loadOpenings, identify } from '../openings/db.js';
// Evaluation bar, move list and navigation shared by views.
import { h } from '../core/util.js';
import { winPercent, formatScore } from '../analysis/classify.js';

export function evalBar() {
  const fill = h('div', { class: 'eval-fill' }), text = h('span', { class: 'eval-text' }, '0.0');
  const el = h('div', { class: 'eval-bar', title: 'Evaluation' }, fill, text);
  return { el, set(score, flipped) {
    el.classList.toggle('flipped', !!flipped);
    if (!score) { fill.style.height = '50%'; text.textContent = '–'; return; }
    fill.style.height = `${winPercent(score)}%`;
    text.textContent = formatScore(score).replace('+', '');
  } };
}

export function moveList(tree, onSelect) {
  const el = h('div', { class: 'moves' });
  const render = () => {
    const out = [];
    const moveEl = (n, showNum) => {
      const [, turn, , , , num] = n.parent.fen.split(' ');
      return [turn === 'w' ? h('span', { class: 'num' }, `${num}.`) : showNum ? h('span', { class: 'num' }, `${num}…`) : null,
        h('button', { class: `move ${n === tree.current ? 'active' : ''} ${n.tag ? `tag-${n.tag}` : ''}`, onclick: () => onSelect(n) }, n.san, n.glyph || '')];
    };
    const walk = (start, target, depth) => {
      let n = start, force = true;
      while (n.children.length) {
        const [main, ...alts] = n.children;
        target.push(moveEl(main, force));
        force = false;
        for (const alt of alts) {
          const inner = [moveEl(alt, true)];
          walk(alt, inner, depth + 1);
          target.push(h('span', { class: 'variation' }, '(', inner, ')'));
          force = true;
        }
        n = main;
      }
    };
    walk(tree.root, out, 0);
    el.replaceChildren();
    el.append(...out.flat(Infinity).filter(Boolean));
    if (!out.length) el.append(h('span', { class: 'muted' }, 'No moves yet. Play a move on the board or import a game.'));
    const active = el.querySelector('.active');
    if (active) el.scrollTop = Math.max(0, active.offsetTop - el.offsetTop - el.clientHeight / 2);
  };
  render();
  return { el, render, setTree(t) { tree = t; render(); } };
}

export function navButtons(go, board) {
  const b = (label, title, fn) => h('button', { class: 'btn icon', title, 'aria-label': title, onclick: fn }, label);
  return h('div', { class: 'row nav-buttons' },
    b('⏮', 'First move', () => go('start')), b('◀', 'Previous move', () => go('back')),
    b('▶', 'Next move', () => go('forward')), b('⏭', 'Last move', () => go('end')),
    board ? b('⇅', 'Flip board', () => board.flip()) : null);
}
/** Arrow-key navigation; returns a cleanup function. */
export function arrowKeys(go) {
  const fn = (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const map = { ArrowLeft: 'back', ArrowRight: 'forward', ArrowUp: 'start', ArrowDown: 'end' };
    if (map[e.key]) { e.preventDefault(); go(map[e.key]); }
  };
  addEventListener('keydown', fn);
  return () => removeEventListener('keydown', fn);
}
export const treeGo = (tree, where) => ({ start: () => tree.toStart(), end: () => tree.toEnd(), back: () => tree.back(), forward: () => tree.forward() })[where]();

/** Name strips above and below the board (display only). */
export function playerPlates(wrap) {
  const plate = () => {
    const avatar = h('span', { class: 'avatar', 'aria-hidden': 'true' }), name = h('b'), sub = h('small');
    return { el: h('div', { class: 'plate' }, avatar, h('span', { class: 'who' }, name, sub)), avatar, name, sub };
  };
  const top = plate(), bottom = plate();
  wrap.parentElement.before(top.el);
  wrap.parentElement.after(bottom.el);
  return { set(orientation, you, opponent, opponentLabel, turn) {
    for (const [p, color, mine] of [[top, orientation === 'w' ? 'b' : 'w', false], [bottom, orientation, true]]) {
      const isYou = you ? color === you : mine;
      p.avatar.textContent = '♟\uFE0E';
      p.avatar.className = `avatar ${color}`;
      p.name.textContent = isYou ? 'You' : opponent;
      p.sub.textContent = `${color === 'w' ? 'White' : 'Black'}${isYou ? '' : ` · ${opponentLabel}`}`;
      p.el.classList.toggle('to-move', turn === color);
    }
  } };
}

/** Name of the opening on the board, from the built-in database. Call after playerPlates so it sits on top. */
export function openingName(wrap) {
  const el = h('div', { class: 'opening-name', 'aria-live': 'polite' });
  wrap.closest('.board-col').prepend(el);
  let db = null, shown = null, failed = false;
  const draw = () => {
    if (!db) { el.textContent = failed ? '📖 Opening names are unavailable.' : '📖 …'; return; }
    const fens = shown ? shown.tree.path(shown.node).map((n) => n.fen) : [];
    const found = identify(db, fens);
    el.textContent = `📖 ${found ? `${found.eco} · ${found.name}` : fens.length ? 'Not in the opening book' : 'Starting position'}`;
    el.title = found?.name || '';
  };
  loadOpenings().then((x) => { db = x; draw(); }).catch(() => { failed = true; draw(); });
  return { set(tree, node) { shown = tree ? { tree, node: node || tree.current } : null; draw(); } };
}
