// Walks EVM bytecode opcode-by-opcode (skipping PUSH immediates and the trailing CBOR metadata)
// and fails if any opcode newer than the `paris` fork appears (PUSH0, TLOAD/TSTORE, MCOPY, BLOBHASH, BLOBBASEFEE).
import fs from 'node:fs'
const FORBIDDEN = { 0x5f: 'PUSH0 (shanghai)', 0x5c: 'TLOAD (cancun)', 0x5d: 'TSTORE (cancun)', 0x5e: 'MCOPY (cancun)', 0x49: 'BLOBHASH (cancun)', 0x4a: 'BLOBBASEFEE (cancun)' }
let failed = false
for (const file of process.argv.slice(2)) {
  const hex = fs.readFileSync(file, 'utf8').trim().replace(/^0x/, '')
  const code = Buffer.from(hex, 'hex')
  // Solidity appends CBOR metadata; its length is in the last 2 bytes. Exclude it (it's data, not code).
  const metaLen = code.readUInt16BE(code.length - 2) + 2
  const end = code.length - metaLen
  const hits = []
  let n = 0
  for (let i = 0; i < end; i++) {
    const op = code[i]
    n++
    if (FORBIDDEN[op]) hits.push(`${FORBIDDEN[op]} @${i}`)
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f // skip PUSH1..PUSH32 data
  }
  console.log(`${file}: ${code.length} bytes, ${n} opcodes scanned, metadata ${metaLen} bytes → ${hits.length ? 'FORBIDDEN: ' + hits.join(', ') : 'OK (no PUSH0 / post-paris opcodes)'}`)
  if (hits.length) failed = true
}
process.exit(failed ? 1 : 0)
