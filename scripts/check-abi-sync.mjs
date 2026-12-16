// Fails the build if the typed ABI the app uses (src/contract/abi.ts) differs from ElyLock.abi.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const json = JSON.parse(fs.readFileSync(path.join(root, 'src/contract/ElyLock.abi.json'), 'utf8'))
const ts = fs.readFileSync(path.join(root, 'src/contract/abi.ts'), 'utf8')
const m = ts.match(/export const elyLockAbi = ([\s\S]*) as const\s*$/)
if (!m) { console.error('abi.ts: could not parse elyLockAbi'); process.exit(1) }
const fromTs = JSON.parse(m[1])
if (JSON.stringify(fromTs) !== JSON.stringify(json)) {
  console.error('ABI drift: src/contract/abi.ts != ElyLock.abi.json — run `npm run compile:contract`')
  process.exit(1)
}
const names = json.filter((e) => e.type === 'function').map((e) => e.name)
for (const fn of ['lock', 'unlock', 'burn', 'extendLock', 'getLock', 'getLockStatus', 'getUserLocks', 'lockCount', 'lockFee']) {
  if (!names.includes(fn)) { console.error(`ABI missing function used by the app: ${fn}`); process.exit(1) }
}
console.log(`ABI in sync (${json.length} entries)`)
