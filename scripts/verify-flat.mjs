// Proves ElyLock.flat.sol and the Hardhat build compile to the same bytecode as src/contract/ElyLock.sol
// (CBOR metadata stripped: it hashes source paths, so it always differs between layouts).
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const solc = require('solc')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const strip = (hex) => { const b = Buffer.from(hex.replace(/^0x/, '').trim(), 'hex'); return b.subarray(0, b.length - (b.readUInt16BE(b.length - 2) + 2)).toString('hex') }
const settings = { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { ElyLock: ['evm.bytecode.object', 'evm.deployedBytecode.object'] } } }
const flat = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'ElyLock.flat.sol': { content: fs.readFileSync(path.join(root, 'src/contract/ElyLock.flat.sol'), 'utf8') } }, settings })))
const errs = (flat.errors || []).filter((e) => e.severity === 'error'); if (errs.length) { console.error(errs); process.exit(1) }
const f = flat.contracts['ElyLock.flat.sol'].ElyLock.evm
const mainRuntime = strip(fs.readFileSync(path.join(root, 'src/contract/ElyLock.runtime.txt'), 'utf8'))
const mainInit = strip(fs.readFileSync(path.join(root, 'src/contract/ElyLock.bytecode.txt'), 'utf8'))
const hh = JSON.parse(fs.readFileSync(path.join(root, '.hardhat/artifacts/src/contract/ElyLock.sol/ElyLock.json'), 'utf8'))
const rows = [
  ['flat runtime   == main runtime', strip(f.deployedBytecode.object) === mainRuntime],
  ['flat creation  == main creation', strip(f.bytecode.object) === mainInit],
  ['hardhat runtime == main runtime', strip(hh.deployedBytecode) === mainRuntime],
  ['hardhat creation == main creation', strip(hh.bytecode) === mainInit],
]
for (const [k, v] of rows) console.log(v ? '✓' : '✗', k)
process.exit(rows.every((r) => r[1]) ? 0 : 1)
