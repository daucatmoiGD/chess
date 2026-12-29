// One shared Stockfish worker. Searches are serialised: starting a new one stops the previous one.
import { detectCapabilities } from './capabilities.js';
import { engineUrl, fullWasmUrl, isFullDownloaded } from './assets.js';
import { parseInfo } from './uci.js';
import { getSettings } from '../settings/settings.js';

export const BUILDS = {
  full: { label: 'Stockfish 19 — full NNUE (strongest, ~95 MB)', js: 'engine/stockfish-19.js', threads: true },
  lite: { label: 'Stockfish 19 Lite — multi-threaded (~1.7 MB)', js: 'engine/stockfish-19-lite.js', wasm: 'engine/stockfish-19-lite.wasm', threads: true },
  single: { label: 'Stockfish 19 Lite — single thread (~1.8 MB)', js: 'engine/stockfish-19-lite-single.js', wasm: 'engine/stockfish-19-lite-single.wasm', threads: false },
  asm: { label: 'Stockfish 19 asm.js — very slow fallback', js: 'engine/stockfish-19-asm.js', threads: false },
};

export function availableBuilds(caps = detectCapabilities()) {
  const list = [];
  if (caps.threads) list.push('full', 'lite');
  if (caps.wasm && caps.simd) list.push('single');
  list.push('asm');
  return list;
}

class Engine {
  constructor() {
    this.worker = null; this.build = null; this.options = {}; this.listeners = new Set();
    this.queue = Promise.resolve(); this.searching = false; this.generation = 0; this.status = 'idle';
    this.name = null; this.downloadProgress = null;
  }
  onStatus(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  setStatus(status, detail) { this.status = status; this.listeners.forEach((f) => f(status, detail)); }

  async resolveBuild() {
    const avail = availableBuilds();
    const wanted = getSettings().engine.build;
    if (wanted !== 'auto' && avail.includes(wanted)) return wanted;
    if (avail.includes('full') && await isFullDownloaded()) return 'full';
    return avail.find((b) => b !== 'full');
  }

  async ensure() {
    let build = await this.resolveBuild();
    if (this.worker && this.build === build) return;
    this.terminate();
    const tried = [build, ...availableBuilds().filter((b) => b !== build && b !== 'full')];
    let lastError;
    for (const b of tried) {
      try { await this.start(b); return; } catch (e) { lastError = e; this.terminate(); }
    }
    this.setStatus('error', lastError?.message);
    throw lastError;
  }

  async start(build) {
    const def = BUILDS[build];
    this.setStatus('loading', def.label);
    let url = engineUrl(def.js);
    if (build === 'full') {
      const wasm = await fullWasmUrl((p) => { this.downloadProgress = p; this.setStatus('loading', `Downloading engine ${Math.round(p * 100)}%`); });
      url += `#${encodeURIComponent(wasm)}`;
    } else if (def.wasm) url += `#${encodeURIComponent(engineUrl(def.wasm))}`;
    this.worker = new Worker(url);
    this.build = build;
    this.options = {};
    this.lines = null;
    this.worker.onmessage = (e) => String(e.data).split('\n').forEach((l) => this.lines?.(l));
    this.worker.onerror = (e) => { e.preventDefault?.(); this.fail?.(new Error(e.message || 'Engine worker failed to start.')); };
    await this.waitFor('uci', (l) => { if (l.startsWith('id name ')) this.name = l.slice(8); return l === 'uciok'; }, 60000);
    await this.waitFor('isready', (l) => l === 'readyok', 120000);
    this.setStatus('ready', this.name);
  }

  waitFor(command, done, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The engine did not respond.')), timeout);
      const finish = () => { clearTimeout(timer); this.lines = null; this.fail = null; };
      this.fail = (err) => { finish(); reject(err); };
      this.lines = (l) => { if (done(l)) { finish(); resolve(); } };
      this.send(command);
    });
  }
  send(cmd) { this.worker?.postMessage(cmd); }

  setOption(name, value) {
    if (this.options[name] === value) return;
    this.options[name] = value;
    this.send(`setoption name ${name} value ${value}`);
  }

  /** Actual configuration in use (never claims unsupported features). */
  info() {
    const def = BUILDS[this.build];
    return def ? { build: this.build, label: def.label, name: this.name,
      threads: def.threads ? (this.options.Threads || 1) : 1, hash: this.options.Hash || 16,
      simd: this.build !== 'asm', multithreaded: def.threads } : null;
  }

  stop() { this.generation++; if (this.searching) this.send('stop'); }

  /**
   * Search a position. params: {fen, moves?, depth?, movetime?, infinite?, multipv?, searchmoves?,
   * limitElo?, skill?, onInfo?}. Resolves {bestmove, lines, aborted}.
   */
  search(params) {
    this.stop();
    const gen = this.generation;
    const job = this.queue.then(() => this.runSearch(params, gen));
    this.queue = job.catch(() => {});
    return job;
  }

  async runSearch(p, gen) {
    const aborted = { bestmove: null, lines: [], aborted: true };
    if (gen !== this.generation) return aborted;
    await this.ensure();
    if (gen !== this.generation) return aborted;
    const set = getSettings().engine;
    if (BUILDS[this.build].threads) this.setOption('Threads', Math.min(set.threads, detectCapabilities().cores));
    this.setOption('Hash', set.hash);
    this.setOption('MultiPV', p.multipv || 1);
    this.setOption('UCI_LimitStrength', !!p.limitElo);
    if (p.limitElo) this.setOption('UCI_Elo', p.limitElo);
    this.setOption('Skill Level', p.skill ?? 20);
    if (p.newGame) this.send('ucinewgame');
    await this.waitFor('isready', (l) => l === 'readyok', 60000);
    if (gen !== this.generation) return aborted;

    this.send(`position fen ${p.fen}${p.moves?.length ? ` moves ${p.moves.join(' ')}` : ''}`);
    let go = 'go';
    if (p.infinite) go += ' infinite';
    else {
      if (p.depth) go += ` depth ${p.depth}`;
      if (p.movetime) go += ` movetime ${p.movetime}`;
    }
    if (p.searchmoves?.length) go += ` searchmoves ${p.searchmoves.join(' ')}`;

    const lines = [];
    this.searching = true;
    this.setStatus('searching', this.name);
    try {
      return await new Promise((resolve, reject) => {
        this.fail = (err) => { this.lines = null; this.terminate(); reject(err); };
        this.lines = (l) => {
          if (l.startsWith('bestmove')) {
            this.lines = null; this.fail = null;
            const bm = l.split(' ')[1];
            resolve({ bestmove: bm === '(none)' ? null : bm, lines: lines.filter(Boolean), aborted: gen !== this.generation });
            return;
          }
          const info = parseInfo(l);
          if (info && !info.bound) {
            lines[info.multipv - 1] = info;
            if (gen === this.generation) p.onInfo?.(info, lines.filter(Boolean));
          }
        };
        this.send(go);
        if (gen !== this.generation) this.send('stop');
      });
    } finally {
      this.searching = false;
      if (this.worker) this.setStatus('ready', this.name);
    }
  }

  terminate() {
    if (this.worker) { try { this.send('quit'); } catch { /* already gone */ } this.worker.terminate(); }
    this.worker = null; this.build = null; this.name = null; this.options = {}; this.searching = false;
  }
  shutdown() { this.stop(); this.terminate(); this.setStatus('idle'); }
}

export const engine = new Engine();
