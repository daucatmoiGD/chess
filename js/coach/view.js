// Coach page: play a game with live commentary, or review a finished one.
import { h } from '../core/util.js';
import { mount as mountPlay } from './play.js';
import { mount as mountReview } from './review-view.js';

export function mount(root, param) {
  const review = param === 'review';
  const body = h('div');
  root.append(h('div', { class: 'tabs' },
    h('a', { class: `tab ${review ? '' : 'active'}`, href: '#coach' }, 'Play with Coach'),
    h('a', { class: `tab ${review ? 'active' : ''}`, href: '#coach/review' }, 'Review a game')), body);
  return (review ? mountReview : mountPlay)(body);
}
