// Interactive board: click and drag input, promotion, highlights, arrows, animation.
import { Chess } from '../../vendor/chess.js';
import { getSettings } from '../settings/settings.js';
import { h } from '../core/util.js';

const FILES = 'abcdefgh';
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
export const pieceEl = (color, type) => {
  const set = getSettings().appearance.pieceSet;
  if (set === 'cburnett') return h('img', { class: 'piece', src: `assets/pieces/${color}${type.toUpperCase()}.svg`, alt: `${color}${type}`, draggable: 'false' });
  return h('span', { class: `piece ${set} ${color}`, role: 'img', 'aria-label': `${color}${type}` },
    set === 'letters' ? type.toUpperCase() : `${GLYPH[type]}\uFE0E`);
};

let audio;
export function playSound(kind) {
  if (!getSettings().appearance.sound) return;
  try {
    audio ||= new AudioContext();
    const freq = { move: 320, capture: 190, check: 520, good: 660, bad: 140 }[kind] || 320;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = 'triangle'; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start(); osc.stop(audio.currentTime + 0.13);
  } catch { /* audio not available */ }
}

export class Board {
  /** opts: {onMove(move)->void, canMove(color)->bool} */
  constructor(container, opts = {}) {
    this.opts = opts;
    this.fen = new Chess().fen();
    this.orientation = 'w';
    this.lastMove = null; this.selected = null; this.arrows = []; this.userArrows = []; this.marks = {};
    this.el = h('div', { class: 'board', tabindex: '0', 'aria-label': 'Chessboard' });
    this.wrap = h('div', { class: 'board-wrap' }, this.el);
    container.append(this.wrap);
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.onSettings = () => this.render();
    addEventListener('settings-changed', this.onSettings);
    this.render();
  }
  destroy() { removeEventListener('settings-changed', this.onSettings); this.cleanupDrag?.(); this.wrap.remove(); }

  set(fen, { lastMove = null, arrows = [], marks = {}, animate = true } = {}) {
    const moved = fen !== this.fen;
    this.fen = fen; this.lastMove = lastMove; this.arrows = arrows; this.marks = marks;
    if (moved) { this.selected = null; this.userArrows = []; }
    this.render(animate && moved ? lastMove : null);
  }
  setArrows(arrows) { this.arrows = arrows; this.drawArrows(); }
  flip(to) { this.orientation = to || (this.orientation === 'w' ? 'b' : 'w'); this.render(); }

  coords(square) {
    const f = FILES.indexOf(square[0]), r = +square[1] - 1;
    return this.orientation === 'w' ? [f, 7 - r] : [7 - f, r];
  }
  squareAt(x, y) {
    const rect = this.el.getBoundingClientRect();
    const cx = Math.floor(((x - rect.left) / rect.width) * 8), cy = Math.floor(((y - rect.top) / rect.height) * 8);
    if (cx < 0 || cx > 7 || cy < 0 || cy > 7) return null;
    return this.orientation === 'w' ? FILES[cx] + (8 - cy) : FILES[7 - cx] + (cy + 1);
  }

  render(animateMove) {
    const a = getSettings().appearance, b = getSettings().board;
    const game = new Chess(this.fen);
    const targets = this.selected && a.legalDots ? game.moves({ square: this.selected, verbose: true }) : [];
    const nodes = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const sq = this.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
        const piece = game.get(sq);
        const cls = ['sq', (FILES.indexOf(sq[0]) + +sq[1]) % 2 ? 'dark' : 'light'];
        if (b.highlights && a.lastMove && this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) cls.push('last');
        if (this.selected === sq) cls.push('selected');
        if (this.marks[sq]) cls.push(`mark-${this.marks[sq]}`);
        if (b.highlights && piece?.type === 'k' && piece.color === game.turn() && game.inCheck()) cls.push('in-check');
        if (targets.some((t) => t.to === sq)) cls.push(piece ? 'target-capture' : 'target');
        const el = h('div', { class: cls.join(' '), 'data-square': sq });
        if (a.coordinates) {
          if (x === 0) el.append(h('span', { class: 'coord rank' }, sq[1]));
          if (y === 7) el.append(h('span', { class: 'coord file' }, sq[0]));
        }
        if (piece) el.append(pieceEl(piece.color, piece.type));
        nodes.push(el);
      }
    }
    this.el.replaceChildren(...nodes);
    this.drawArrows();
    if (animateMove && a.animations) {
      const piece = this.el.querySelector(`[data-square="${animateMove.to}"] .piece`);
      const [fx, fy] = this.coords(animateMove.from), [tx, ty] = this.coords(animateMove.to);
      piece?.animate([{ transform: `translate(${(fx - tx) * 100}%, ${(fy - ty) * 100}%)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    }
  }

  drawArrows() {
    this.el.querySelector('svg.arrows')?.remove();
    const all = [...this.arrows, ...this.userArrows];
    if (!all.length) return;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 8 8'); svg.classList.add('arrows');
    for (const { from, to, kind = 'best' } of all) {
      const [x1, y1] = this.coords(from).map((v) => v + 0.5), [x2, y2] = this.coords(to).map((v) => v + 0.5);
      const ang = Math.atan2(y2 - y1, x2 - x1), c = Math.cos(ang), s = Math.sin(ang);
      const bx = x2 - c * 0.4, by = y2 - s * 0.4;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${x1 - s * 0.08} ${y1 + c * 0.08}L${bx - s * 0.08} ${by + c * 0.08}L${bx - s * 0.23} ${by + c * 0.23}L${x2} ${y2}L${bx + s * 0.23} ${by - c * 0.23}L${bx + s * 0.08} ${by - c * 0.08}L${x1 + s * 0.08} ${y1 - c * 0.08}Z`);
      path.setAttribute('class', `arrow-${kind}`);
      svg.append(path);
    }
    this.el.append(svg);
  }

  down(e) {
    const sq = this.squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (e.button === 2) return this.rightDrag(sq);
    if (e.button !== 0) return;
    const mode = getSettings().board.inputMode;
    this.userArrows = [];
    const game = new Chess(this.fen);
    const piece = game.get(sq);
    const movable = piece && piece.color === game.turn() && (this.opts.canMove?.(piece.color) ?? !!this.opts.onMove);

    if (this.selected && this.selected !== sq && mode !== 'drag') {
      if (game.moves({ square: this.selected, verbose: true }).some((m) => m.to === sq)) return this.tryMove(this.selected, sq);
    }
    if (!movable) { this.selected = null; this.render(); return; }
    e.preventDefault();
    const wasSelected = this.selected === sq;
    this.selected = sq; this.render();
    if (mode === 'click') return;

    const img = this.el.querySelector(`[data-square="${sq}"] .piece`);
    const size = this.el.getBoundingClientRect().width / 8;
    const sx = e.clientX, sy = e.clientY;
    let dragged = false;
    const move = (ev) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) dragged = true;
      if (!dragged) return;
      const rect = img.parentElement.getBoundingClientRect();
      img.classList.add('dragging');
      img.style.transform = `translate(${ev.clientX - rect.left - size / 2}px, ${ev.clientY - rect.top - size / 2}px)`;
    };
    const up = (ev) => {
      this.cleanupDrag();
      const to = this.squareAt(ev.clientX, ev.clientY);
      if (dragged && to && to !== sq) this.tryMove(sq, to);
      else { if (!dragged && wasSelected) this.selected = null; this.render(); }
    };
    this.cleanupDrag = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  rightDrag(from) {
    if (!getSettings().board.userArrows) return;
    addEventListener('pointerup', (e) => {
      const to = this.squareAt(e.clientX, e.clientY);
      if (to && to !== from) this.userArrows.push({ from, to, kind: 'user' });
      else this.userArrows = [];
      this.drawArrows();
    }, { once: true });
  }

  async tryMove(from, to) {
    const game = new Chess(this.fen);
    const options = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    this.selected = null;
    if (!options.length) return this.render();
    let promotion;
    if (options[0].promotion) {
      promotion = await this.askPromotion(game.turn());
      if (!promotion) return this.render();
    }
    this.render();
    this.opts.onMove?.({ from, to, promotion });
  }
  askPromotion(color) {
    return new Promise((resolve) => {
      const done = (v) => { box.remove(); resolve(v); };
      const box = h('div', { class: 'promo', onpointerdown: (e) => e.stopPropagation(), onclick: () => done(null) },
        ['q', 'r', 'b', 'n'].map((t) => h('button', { 'aria-label': `Promote to ${t}`, onclick: (e) => { e.stopPropagation(); done(t); } }, pieceEl(color, t))));
      this.wrap.append(box);
    });
  }
}
