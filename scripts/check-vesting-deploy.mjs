// Read-only check of the deployed VestingContract. Uses no key and sends nothing.
//
//   npm --prefix contracts-test run compile && node scripts/check-vesting-deploy.mjs [--rpc URL]
//
// Compares the on-chain runtime bytecode with the local Hardhat build (CBOR metadata ignored), then checks the
// chain ID, the fee cap and that the fee recipient is set. Prints one line per check and exits 0 / 1.
import fs from 'node:fs'
import { createPublicClient, http, parseAbi } from 'viem'

const ADDRESS = '0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8'
const i = process.argv.indexOf('--rpc')
const rpc = i > 0 ? process.argv[i + 1] : 'https://rpc.elysium.kinetiq.xyz'
const artifact = new URL('../contracts-test/artifacts/contracts/VestingContract.sol/VestingContract.json', import.meta.url)
if (!fs.existsSync(artifact)) {
  console.error('No local build found. Run: npm --prefix contracts-test run compile')
  process.exit(1)
}

const stripMetadata = (hex) => {
  const b = Buffer.from(hex.replace(/^0x/, ''), 'hex')
  return b.subarray(0, b.length - (b.readUInt16BE(b.length - 2) + 2)).toString('hex')
}

const abi = parseAbi([
  'function owner() view returns (address)',
  'function feeRecipient() view returns (address)',
  'function vestingFee() view returns (uint256)',
  'function MAX_FEE() view returns (uint256)',
])
const client = createPublicClient({ transport: http(rpc, { timeout: 15_000 }) })
const read = (functionName) => client.readContract({ address: ADDRESS, abi, functionName })

const local = JSON.parse(fs.readFileSync(artifact, 'utf8')).deployedBytecode
const [chainId, code, owner, feeRecipient, fee, maxFee] = await Promise.all([
  client.getChainId(),
  client.getCode({ address: ADDRESS }),
  read('owner'),
  read('feeRecipient'),
  read('vestingFee'),
  read('MAX_FEE'),
])

const rows = [
  [chainId === 99901, 'chain ID', chainId],
  [!!code && stripMetadata(code) === stripMetadata(local), 'runtime bytecode', 'compared with the local build, metadata ignored'],
  [maxFee === 10n ** 18n && fee <= maxFee, 'fee cap', `MAX_FEE ${maxFee} wei`],
  [!/^0x0+$/.test(feeRecipient), 'fee recipient', feeRecipient],
]
console.log(`VestingContract ${ADDRESS}, owner ${owner}`)
for (const [ok, name, detail] of rows) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}`)
process.exitCode = rows.every(([ok]) => ok) ? 0 : 1
