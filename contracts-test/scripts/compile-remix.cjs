// Compiles VestingContract.remix.sol with solc-js 0.8.20 (paris, optimizer 200) resolving
// "@openzeppelin/contracts@5.0.2/..." to the installed OZ 5.0.2, then checks every import path exists,
// the ABI equals src/contract/VestingContract.abi.json, and the runtime bytecode equals the Hardhat build
// (ignoring the trailing CBOR metadata, which embeds the source paths).
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '../..')
const solc = require(path.join(root, 'node_modules/solc')) // devDependency of the root project: run npm ci there first
const oz = path.resolve(__dirname, '../node_modules/@openzeppelin/contracts')
const ozVersion = require(path.join(oz, 'package.json')).version
if (ozVersion !== '5.0.2') throw new Error('installed OZ is ' + ozVersion)
const file = path.join(root, 'src/contract/VestingContract.remix.sol')
const code = fs.readFileSync(file, 'utf8')

const imports = [...code.matchAll(/^import .*? from "([^"]+)";/gm)].map((m) => m[1])
let ok = true
for (const i of imports) {
  const rel = i.replace('@openzeppelin/contracts@5.0.2/', '')
  const exists = i.startsWith('@openzeppelin/contracts@5.0.2/') && fs.existsSync(path.join(oz, rel))
  console.log((exists ? 'OK   ' : 'MISSING ') + i)
  ok = ok && exists
}
if (!ok) process.exit(1)

const input = {
  language: 'Solidity',
  sources: { 'VestingContract.remix.sol': { content: code } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } },
}
const findImports = (p) => {
  const m = p.match(/^@openzeppelin\/contracts(?:@5\.0\.2)?\/(.*)$/)
  const full = m && path.join(oz, m[1])
  return full && fs.existsSync(full) ? { contents: fs.readFileSync(full, 'utf8') } : { error: 'not found: ' + p }
}
const res = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }))
const errs = (res.errors || []).filter((e) => e.severity === 'error')
for (const e of res.errors || []) console.log(e.severity.toUpperCase(), e.formattedMessage)
if (errs.length) { console.log('COMPILE: FAIL'); process.exit(1) }
console.log('solc', solc.version(), '=> COMPILE: OK')

const c = res.contracts['VestingContract.remix.sol'].VestingContract
const abiFile = JSON.parse(fs.readFileSync(path.join(root, 'src/contract/VestingContract.abi.json'), 'utf8'))
console.log('ABI identical to src/contract/VestingContract.abi.json:', JSON.stringify(c.abi) === JSON.stringify(abiFile), `(${c.abi.length} vs ${abiFile.length} entries)`)

const strip = (hex) => { const b = hex.replace(/^0x/, ''); const n = parseInt(b.slice(-4), 16); return b.slice(0, b.length - (n + 2) * 2) }
const hh = require('../artifacts/contracts/VestingContract.sol/VestingContract.json')
console.log('runtime bytecode (minus metadata) identical to Hardhat build of src file:', strip(c.evm.deployedBytecode.object) === strip(hh.deployedBytecode))
console.log('creation bytes', c.evm.bytecode.object.length / 2, '| runtime bytes', c.evm.deployedBytecode.object.length / 2)
