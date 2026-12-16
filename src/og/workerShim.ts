// Makes satori 0.63 (the engine scripts/og-prerender.mjs also uses) run inside a
// Cloudflare Worker. Import this module BEFORE 'satori/standalone'.
//
// satori bundles HarfBuzz as an Emscripten single-file build. In a Worker it fails twice:
//   1. at import it reads `self.location.href` (Workers have no `location`): "Cannot read properties of undefined (reading 'href')";
//   2. it then compiles its inlined wasm from bytes, which Workers forbid (only precompiled wasm modules are allowed).
// Fix: give `location` a harmless value, and when WebAssembly.instantiate is handed exactly HarfBuzz's bytes,
// instantiate the precompiled module src/og/harfbuzz.wasm instead (extracted by scripts/extract-hb-wasm.mjs;
// satori is pinned to an exact version in package.json so the bytes cannot drift).

// @ts-expect-error wasm module import (resolved by wrangler's bundler as a WebAssembly.Module)
import hbModule from './harfbuzz.wasm'

const g = globalThis as unknown as { location?: { href: string } }
if (typeof g.location === 'undefined') {
  Object.defineProperty(globalThis, 'location', { value: { href: 'https://elylock.com/' }, configurable: true, writable: true })
}

const HB_BYTES = 381964
const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d]

const toBytes = (src: unknown): Uint8Array | undefined => {
  if (src instanceof ArrayBuffer) return new Uint8Array(src)
  if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
  return undefined
}

const original = WebAssembly.instantiate.bind(WebAssembly) as (s: unknown, i?: WebAssembly.Imports) => Promise<unknown>
const patched = (src: unknown, imports?: WebAssembly.Imports) => {
  const bytes = toBytes(src)
  if (bytes && bytes.byteLength === HB_BYTES && WASM_MAGIC.every((b, i) => bytes[i] === b)) {
    // instantiate(Module) resolves to an Instance; Emscripten expects { module, instance } as from instantiate(bytes)
    return original(hbModule as WebAssembly.Module, imports).then((instance) => ({ module: hbModule, instance }))
  }
  return original(src, imports)
}
;(WebAssembly as unknown as { instantiate: typeof patched }).instantiate = patched

export {}
