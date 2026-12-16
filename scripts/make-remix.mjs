// Writes src/contract/ElyLock.remix.sol: same source, imports pinned to @openzeppelin/contracts@5.0.2 for Remix.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = fs.readFileSync(path.join(root, 'src/contract/ElyLock.sol'), 'utf8')
const out = src.replace(/"@openzeppelin\/contracts\//g, '"@openzeppelin/contracts@5.0.2/')
if (out === src) throw new Error('no imports rewritten')
fs.writeFileSync(path.join(root, 'src/contract/ElyLock.remix.sol'), out)
console.log('ElyLock.remix.sol written,', (out.match(/@5\.0\.2/g) || []).length, 'imports pinned')
