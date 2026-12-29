// Feature detection. Nothing is assumed; the UI only offers what is really available.
const validate = (bytes) => { try { return WebAssembly.validate(new Uint8Array(bytes)); } catch { return false; } };

export function detectCapabilities() {
  const wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiateStreaming === 'function';
  // Tiny module using a v128 instruction.
  const simd = wasm && validate([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]);
  const sharedMemory = typeof SharedArrayBuffer === 'function' && globalThis.crossOriginIsolated === true;
  const cores = navigator.hardwareConcurrency || 1;
  return { wasm, simd, sharedMemory, threads: wasm && simd && sharedMemory, cores,
    deviceMemory: navigator.deviceMemory || null };
}
