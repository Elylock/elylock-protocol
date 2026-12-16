// Writes src/contract/VestingContract.remix.sol (same code as VestingContract.sol, OZ imports pinned to @5.0.2),
// mirroring scripts/make-remix.mjs for ElyLock. Source of truth stays src/contract/VestingContract.sol.
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/contract/VestingContract.sol'), 'utf8')
const out = src.replace(/"@openzeppelin\/contracts\//g, '"@openzeppelin/contracts@5.0.2/')
if (out === src) throw new Error('no imports rewritten')
fs.writeFileSync(path.join(root, 'src/contract/VestingContract.remix.sol'), out)
console.log('VestingContract.remix.sol written,', (out.match(/@5\.0\.2/g) || []).length, 'imports pinned')
