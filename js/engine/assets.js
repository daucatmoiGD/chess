// Engine files. The full NNUE build is split into parts (Cloudflare Pages has a per-file size limit)
// and kept in its own cache so app updates never force a ~100 MB re-download.
export const ENGINE_CACHE = 'chessmango-engine-sf19';
export const FULL_PARTS = [0, 1, 2, 3, 4].map((i) => `engine/stockfish-19.wasm.part${i}`);
export const FULL_SIZE = 99076105;
const abs = (p) => new URL(`../../${p}`, import.meta.url).href;
export const engineUrl = abs;

export async function isFullDownloaded() {
  if (!globalThis.caches) return false;
  const cache = await caches.open(ENGINE_CACHE);
  const hits = await Promise.all(FULL_PARTS.map((p) => cache.match(abs(p))));
  return hits.every(Boolean);
}

async function fetchPart(path, cache) {
  const url = abs(path);
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download ${path} (HTTP ${res.status}). If you host this site, set the build command to: node scripts/fetch-engine.mjs`);
  const copy = res.clone();
  const buf = await res.arrayBuffer();
  try { await cache?.put(url, copy); } catch { /* quota exceeded: engine still works this session */ }
  return buf;
}

let blobUrl;
export async function downloadFull(onProgress) {
  const cache = globalThis.caches ? await caches.open(ENGINE_CACHE) : null;
  const parts = [];
  let loaded = 0;
  for (const p of FULL_PARTS) {
    const buf = await fetchPart(p, cache);
    parts.push(buf);
    loaded += buf.byteLength;
    onProgress?.(loaded / FULL_SIZE);
  }
  if (loaded !== FULL_SIZE) {
    for (const p of FULL_PARTS) await cache?.delete(abs(p));
    throw new Error('The engine download was incomplete. Please try again.');
  }
  return parts;
}
export async function fullWasmUrl(onProgress) {
  if (!blobUrl) blobUrl = URL.createObjectURL(new Blob(await downloadFull(onProgress), { type: 'application/wasm' }));
  return blobUrl;
}
export async function deleteEngineCache() {
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  await caches?.delete(ENGINE_CACHE);
}
