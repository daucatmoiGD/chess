// Downloads the full NNUE engine from the official npm package and splits it into parts < 25 MiB.
// Used as the Cloudflare Pages build command, so the ~99 MB binary never has to live in the repository.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HASHES = ["f3139b03451dbaaef7f85174221f3e2aa9732f7ca0165071e722ea7fef4a4da8", "267b1c44cf5de3d10f6bf9ed266ac0bc608f03edbb5b519f16d1c2c1a61e8d3a", "950397eb3a5b624244f28556df5ea6400aec4b8faccf2e390f574cc8fce8a5eb", "86609dda76907e376a7e13a50cb28365d635df58301e8f8e28c9eb38179d9cf3", "b3f90748e2ea7c9aefdc13a8ac8154df73ab5880dc201851dc018549c5c83dde"];
const engine = fileURLToPath(new URL('../engine/', import.meta.url));
const part = (i) => join(engine, `stockfish-19.wasm.part${i}`);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const complete = () => HASHES.every((h, i) => existsSync(part(i)) && sha(readFileSync(part(i))) === h);

if (complete()) {
  console.log('Full engine already present.');
} else {
  // Temporary folder outside the site, so nothing oversized ends up in the deployment.
  const tmp = mkdtempSync(join(tmpdir(), 'sf-'));
  try {
    execFileSync('npm', ['pack', 'stockfish@19.0.2', '--silent'], { cwd: tmp, stdio: 'inherit', shell: process.platform === 'win32' });
    execFileSync('tar', ['-xzf', 'stockfish-19.0.2.tgz', 'package/bin/stockfish-19.wasm'], { cwd: tmp });
    const wasm = readFileSync(join(tmp, 'package/bin/stockfish-19.wasm'));
    const size = Math.ceil(wasm.length / HASHES.length);
    HASHES.forEach((_, i) => writeFileSync(part(i), wasm.subarray(i * size, (i + 1) * size)));
    if (!complete()) throw new Error('Engine checksum mismatch.');
    console.log(`Full engine ready: ${HASHES.length} parts, ${wasm.length} bytes.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
