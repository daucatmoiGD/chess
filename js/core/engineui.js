// Visible engine state so the UI never pretends the engine is doing something it is not.
import { engine } from '../engine/engine.js';
import { h } from './util.js';

export function engineStatus() {
  const el = h('div', { class: 'engine-status muted small' });
  const render = (status, detail) => {
    const info = engine.info();
    el.textContent = status === 'loading' ? `⏳ ${detail || 'Loading engine…'}`
      : status === 'error' ? `⚠ Engine failed: ${detail || 'unknown error'}`
      : info ? `${status === 'searching' ? '● Thinking' : '○ Ready'} · ${info.name || info.label} · ${info.threads} thread${info.threads > 1 ? 's' : ''} · ${info.hash} MB hash`
      : 'Engine starts on first use';
  };
  render(engine.status);
  const off = engine.onStatus(render);
  return { el, destroy: off };
}
export const reportError = (toast) => (e) => { if (e?.name !== 'AbortError') { console.warn(e); toast(e.message || String(e), 'error'); } };
