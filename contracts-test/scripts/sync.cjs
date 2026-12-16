// Copies ../src/contract/VestingContract.sol into ./contracts (Hardhat needs sources inside its root).
const fs = require('fs'), path = require('path')
const src = path.resolve(__dirname, '../../src/contract/VestingContract.sol')
const dst = path.resolve(__dirname, '../contracts/VestingContract.sol')
fs.copyFileSync(src, dst)
console.log('synced src/contract/VestingContract.sol')
