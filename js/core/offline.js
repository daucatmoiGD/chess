// Service worker registration, updates, installation and cache status.
import { toast, h } from './util.js';

export const offline = {
  installPrompt: null,
  async register() {
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installPrompt = e; dispatchEvent(new Event('install-available')); });
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const offer = (worker) => {
        const bar = h('div', { class: 'update-bar' }, 'A new version of ChessMango is ready. ',
          h('button', { class: 'btn small primary', onclick: () => {
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
            worker.postMessage('skip-waiting');
          } }, 'Update'));
        document.body.append(bar);
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w.addEventListener('statechange', () => {
          if (w.state !== 'installed') return;
          if (navigator.serviceWorker.controller) offer(w); else toast('ChessMango is ready to work offline.');
        });
      });
    } catch (e) { console.warn('Service worker registration failed', e); }
  },
  async install() { await this.installPrompt?.prompt(); this.installPrompt = null; },
  async status() {
    const supported = 'serviceWorker' in navigator && !!globalThis.caches;
    let files = 0, ready = false;
    if (supported) {
      const names = (await caches.keys()).filter((k) => k.startsWith('chessmango-app-'));
      for (const n of names) { const c = await caches.open(n); files += (await c.keys()).length; ready ||= !!(await c.match('./')); }
    }
    const est = await navigator.storage?.estimate?.().catch(() => null);
    return { supported, files, ready, usage: est?.usage ?? null, quota: est?.quota ?? null };
  },
  async preload(paths) { await Promise.all(paths.map(async (p) => { const r = await fetch(p); if (!r.ok) throw new Error(`Could not load ${p}`); })); },
  async clear() {
    for (const k of await caches?.keys() || []) if (k.startsWith('chessmango-app-')) await caches.delete(k);
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.unregister();
  },
};
