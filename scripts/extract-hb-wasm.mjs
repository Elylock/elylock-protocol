// Extracts the HarfBuzz wasm that satori inlines (base64) into src/og/harfbuzz.wasm.
// Cloudflare Workers cannot compile wasm from bytes at runtime, so src/og/workerShim.ts
// imports this file as a precompiled module instead. Re-run after any satori upgrade.
import { readFileSync, writeFileSync } from 'node:fs'
const src = readFileSync(new URL('../node_modules/satori/dist/standalone.js', import.meta.url), 'utf8')
const m = /="(AGFzbQ[A-Za-z0-9+/=]+)"/.exec(src)
if (!m) throw new Error('inline HarfBuzz wasm not found in satori/dist/standalone.js')
const bytes = Buffer.from(m[1], 'base64')
if (bytes.readUInt32BE(0) !== 0x0061736d) throw new Error('not a wasm binary')
writeFileSync(new URL('../src/og/harfbuzz.wasm', import.meta.url), bytes)
console.log(`src/og/harfbuzz.wasm: ${bytes.length} bytes`)
