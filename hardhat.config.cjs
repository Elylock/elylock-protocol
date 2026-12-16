// Hardhat is used only to test the ElyLock contract (the app itself is Vite).
// Compiles src/contract/ElyLock.sol + test/contracts/*.sol with the exact deploy settings.
require('@nomicfoundation/hardhat-ethers')
require('@nomicfoundation/hardhat-chai-matchers')

const path = require('path')
const fs = require('fs')
const { subtask } = require('hardhat/config')
const { TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS } = require('hardhat/builtin-tasks/task-names')

// Only compile the real contract + test mocks. src/contract also holds the Remix copy
// (versioned imports) and the flattened file, which must not be compiled twice.
subtask(TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS).setAction(async (_, hre) => {
  const root = hre.config.paths.root
  const mocks = path.join(root, 'test', 'contracts')
  return [
    path.join(root, 'src', 'contract', 'ElyLock.sol'),
    ...fs.readdirSync(mocks).filter((f) => f.endsWith('.sol')).map((f) => path.join(mocks, f)),
  ]
})

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
    },
  },
  paths: {
    sources: './src/contract',
    tests: './test',
    cache: './.hardhat/cache',
    artifacts: './.hardhat/artifacts',
  },
  mocha: { timeout: 120000 },
}
