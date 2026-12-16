// Rebuilds the exact Remix Standard JSON compile input for ElyLock and checks the result against the
// on-chain creation tx input (byte-for-byte, INCLUDING the metadata hash).
//   node scripts/remix-standard-json.mjs [--tx 0x..] [--out deployments/ElyLock.standard-input.json]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const solc = require('solc')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const TX = flag('--tx', '0xe73b6321ff959cccf80f8b2f1f0eb5bf73331ef8dd7078a5f4bdcd64fea7f4ee')
const OUT = flag('--out', 'deployments/ElyLock.standard-input.json')
const CTOR = '000000000000000000000000cdd682dab5ee89a245a71d6a6d5b5193706fb019'

const r = await fetch('https://rpc.elysium.kinetiq.xyz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionByHash', params: [TX] }) })
const onchain = (await r.json()).result.input.toLowerCase().replace(/^0x/, '')
console.log(`on-chain creation input: ${onchain.length / 2} bytes`)

const OZ = '@openzeppelin/contracts@5.0.2/'
const ozDir = path.join(root, 'node_modules/@openzeppelin/contracts')
if (JSON.parse(fs.readFileSync(path.join(ozDir, 'package.json'), 'utf8')).version !== '5.0.2') throw new Error('node_modules OZ is not 5.0.2')

function compile(mainContent) {
  const sources = { 'ElyLock.sol': { content: mainContent } }
  // Resolve the full import graph exactly as Remix keys it.
  const queue = ['ElyLock.sol']
  while (queue.length) {
    const key = queue.shift()
    const src = sources[key].content
    for (const m of src.matchAll(/import\s+(?:\{[^}]*\}\s+from\s+)?"([^"]+)"/g)) {
      const imp = m[1]
      const full = imp.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(key), imp)) : imp
      if (!sources[full]) {
        if (!full.startsWith(OZ)) throw new Error('unexpected import ' + full)
        sources[full] = { content: fs.readFileSync(path.join(ozDir, full.slice(OZ.length)), 'utf8') }
        queue.push(full)
      }
    }
  }
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
      outputSelection: { '*': { '': ['ast'], '*': ['abi', 'metadata', 'evm.bytecode', 'evm.deployedBytecode', 'evm.methodIdentifiers'] } },
    },
  }
  const out = JSON.parse(solc.compile(JSON.stringify(input)))
  const errs = (out.errors || []).filter((e) => e.severity === 'error')
  if (errs.length) throw new Error(errs.map((e) => e.formattedMessage).join('\n'))
  return { input, bytecode: out.contracts['ElyLock.sol'].ElyLock.evm.bytecode.object }
}

const lf = fs.readFileSync(path.join(root, 'src/contract/ElyLock.remix.sol'), 'utf8').replace(/\r\n/g, '\n')
const variants = {
  'LF (file as-is)': lf,
  'CRLF (clipboard-converted)': lf.replace(/\n/g, '\r\n'),
  'LF, no trailing newline': lf.replace(/\n$/, ''),
  'CRLF, no trailing newline': lf.replace(/\n$/, '').replace(/\n/g, '\r\n'),
}
let found = null
for (const [name, content] of Object.entries(variants)) {
  const { input, bytecode } = compile(content)
  const full = (bytecode + CTOR).toLowerCase()
  const exact = full === onchain
  const strip = (h) => { const b = Buffer.from(h, 'hex'); return b.subarray(0, b.length - (b.readUInt16BE(b.length - 2) + 2)).toString('hex') }
  const codeOnly = strip(bytecode) === strip(onchain.slice(0, -CTOR.length))
  console.log(`${exact ? '✓ EXACT' : codeOnly ? '~ code-only' : '✗ differs'}  ${name}`)
  if (exact && !found) found = { name, input }
}
if (found) {
  fs.writeFileSync(path.join(root, OUT), JSON.stringify(found.input, null, 2) + '\n')
  console.log(`\nFULL MATCH reproduced with "${found.name}" → ${OUT}`)
} else {
  console.log('\nNo exact (metadata-inclusive) match: need Remix build-info JSON for a full verification.')
  process.exitCode = 1
}
