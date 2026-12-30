import { showVisits } from './core/visits.js';
import { applyAppearance, getSettings } from './settings/settings.js';
import { offline } from './core/offline.js';
import { h, clear, toast, fill } from './core/util.js';
import { icon } from './core/icons.js';

const ROUTES = {
  analysis: ['Analysis', () => import('./analysis/view.js')],
  bot: ['Play Bot', () => import('./bot/view.js')],
  coach: ['Coach', () => import('./coach/view.js')],
  openings: ['Openings', () => import('./openings/view.js')],
  puzzles: ['Puzzles', () => import('./puzzles/view.js')],
  settings: ['Settings', () => import('./settings/view.js')],
};

// Page headings (presentation only).
const HEADINGS = {
  analysis: ['Analysis board', 'Explore any position with Stockfish.'],
  bot: ['Play the bot', 'Pick a level and enjoy a game.'],
  coach: ['Coach Mango', 'Learn from every move you make.'],
  openings: ['Openings', 'Explore lines and build your own repertoire.'],
  puzzles: ['Puzzles', 'Sharpen your tactics, one position at a time.'],
  settings: ['Settings', 'Make ChessMango yours.'],
};

applyAppearance();
matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyAppearance);
const main = document.getElementById('app');
const nav = document.getElementById('nav');
let cleanup = null, turn = 0;

async function route() {
  const [name, param] = location.hash.slice(1).split('/');
  const key = ROUTES[name] ? name : 'analysis';
  const my = ++turn;
  nav.replaceChildren(...Object.entries(ROUTES).map(([id, [label]]) =>
    h('a', { href: `#${id}`, class: id === key ? 'active' : '', 'aria-current': id === key ? 'page' : null }, icon(id), h('span', {}, label))));
  document.getElementById('page-title').textContent = HEADINGS[key][0];
  document.getElementById('page-sub').textContent = HEADINGS[key][1];
  document.getElementById('page-icon').replaceChildren(icon(key));
  document.body.dataset.route = key;
  document.title = `${ROUTES[key][0]} · ChessMango`;
  try {
    const view = await ROUTES[key][1]();
    if (my !== turn) return;
    cleanup?.(); cleanup = null;
    clear(main);
    cleanup = view.mount(main, param);
  } catch (e) {
    console.error(e);
    fill(main, h('p', { class: 'error' }, `This page could not be loaded: ${e.message}. If you are offline, open ChessMango once while online first.`));
  }
}
addEventListener('hashchange', route);

showVisits(document.getElementById('visits'));
const online = document.getElementById('online');
const showOnline = () => { online.textContent = navigator.onLine ? 'Online' : 'Offline'; online.classList.toggle('off', !navigator.onLine); };
addEventListener('online', showOnline); addEventListener('offline', showOnline);
showOnline();
addEventListener('unhandledrejection', (e) => { if (e.reason?.name !== 'AbortError') toast(e.reason?.message || 'Something went wrong.', 'error'); });
getSettings();
offline.register();
route();
