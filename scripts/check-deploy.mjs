// Post-deploy sanity check for ElyLock. Read-only (no key, sends nothing).
//
//   node scripts/check-deploy.mjs <contractAddress> [--owner 0x..] [--fee-recipient 0x..] [--rpc URL] [--chain-id 99901]
//
// Checks:
//   1. RPC is chain 99901
//   2. on-chain runtime bytecode == local deployedBytecode (src/contract/ElyLock.runtime.txt), CBOR metadata ignored
//   3. owner(), feeRecipient() match the expected addresses (default: the planned deployer)
//   4. lockFee() <= MAX_FEE, MAX_FEE == 1 ether, lockCount() readable
// Prints PASS / FAIL and exits 0 / 1.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPublicClient, formatEther, getAddress, http, isAddress, parseAbi } from 'viem'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_DEPLOYER = '0xCdD682Dab5EE89a245A71D6a6D5b5193706Fb019'

const args = process.argv.slice(2)
const flag = (name, def) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : def
}
const address = args.find((a) => !a.startsWith('--') && isAddress(a))
if (!address) {
  console.error('usage: node scripts/check-deploy.mjs <contractAddress> [--owner 0x..] [--fee-recipient 0x..] [--rpc URL] [--chain-id N]')
  process.exit(1)
}
const rpc = flag('--rpc', 'https://rpc.elysium.kinetiq.xyz')
const expectChain = Number(flag('--chain-id', '99901'))

// Expected owner/feeRecipient: --flags win; otherwise the current values recorded in
// deployments/elysium-mainnet.json (when checking that address); otherwise the deployer.
let recorded = {}
try {
  const d = JSON.parse(fs.readFileSync(path.join(root, 'deployments/elysium-mainnet.json'), 'utf8'))
  if (getAddress(d.address) === getAddress(address)) recorded = { owner: d.currentOwner ?? d.deployer, feeRecipient: d.currentFeeRecipient ?? d.deployer }
} catch {
  /* no record → defaults */
}
const expectOwner = getAddress(flag('--owner', recorded.owner ?? DEFAULT_DEPLOYER))
const expectFeeRecipient = getAddress(flag('--fee-recipient', recorded.feeRecipient ?? expectOwner))
const source = args.includes('--owner') ? 'flags' : recorded.owner ? 'deployments/elysium-mainnet.json' : 'default deployer'

const abi = parseAbi([
  'function owner() view returns (address)',
  'function feeRecipient() view returns (address)',
  'function lockFee() view returns (uint256)',
  'function lockCount() view returns (uint256)',
  'function MAX_FEE() view returns (uint256)',
])
const client = createPublicClient({ transport: http(rpc, { timeout: 15_000 }) })

const stripMetadata = (hex) => {
  const b = Buffer.from(hex.replace(/^0x/, '').trim(), 'hex')
  if (b.length < 2) return ''
  const metaLen = b.readUInt16BE(b.length - 2) + 2
  return metaLen < b.length ? b.subarray(0, b.length - metaLen).toString('hex') : b.toString('hex')
}

let fail = 0
const row = (ok, name, detail) => {
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(22)} ${detail}`)
  if (!ok) fail++
}

console.log(`ElyLock deploy check — ${getAddress(address)} via ${rpc}`)
console.log(`expected owner ${expectOwner}, feeRecipient ${expectFeeRecipient} (from ${source})\n`)

const chainId = await client.getChainId()
row(chainId === expectChain, 'chainId', `${chainId}${chainId === expectChain ? '' : ` (expected ${expectChain})`}`)

const code = await client.getCode({ address })
if (!code || code === '0x') {
  row(false, 'bytecode', 'no contract code at this address')
} else {
  const local = stripMetadata(fs.readFileSync(path.join(root, 'src/contract/ElyLock.runtime.txt'), 'utf8'))
  const onchain = stripMetadata(code)
  row(onchain === local, 'runtime bytecode', onchain === local ? `matches local build (${local.length / 2} bytes, metadata ignored)` : `MISMATCH (on-chain ${onchain.length / 2} bytes vs local ${local.length / 2})`)
}

const read = async (fn) => {
  try {
    return await client.readContract({ address, abi, functionName: fn })
  } catch (e) {
    row(false, `${fn}()`, `call failed: ${e.shortMessage ?? e.message}`)
    return undefined
  }
}
const [owner, feeRecipient, lockFee, lockCount, maxFee] = [await read('owner'), await read('feeRecipient'), await read('lockFee'), await read('lockCount'), await read('MAX_FEE')]
if (owner !== undefined) row(getAddress(owner) === expectOwner, 'owner()', `${owner}${getAddress(owner) === expectOwner ? '' : ` (expected ${expectOwner})`}`)
if (feeRecipient !== undefined) row(getAddress(feeRecipient) === expectFeeRecipient, 'feeRecipient()', `${feeRecipient}${getAddress(feeRecipient) === expectFeeRecipient ? '' : ` (expected ${expectFeeRecipient})`}`)
if (maxFee !== undefined) row(maxFee === 10n ** 18n, 'MAX_FEE', `${formatEther(maxFee)} HYPE`)
if (lockFee !== undefined) row(maxFee === undefined || lockFee <= maxFee, 'lockFee()', `${formatEther(lockFee)} HYPE`)
if (lockCount !== undefined) row(true, 'lockCount()', `${lockCount}`)

console.log(`\n${fail ? `FAIL (${fail} check${fail > 1 ? 's' : ''})` : 'PASS'}`)
// exitCode (not process.exit): avoids a Node-on-Windows libuv abort while HTTP sockets are still closing.
process.exitCode = fail ? 1 : 0
