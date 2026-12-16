// Isolated harness: compiles a COPY of ../src/contract/VestingContract.sol (see scripts/sync.cjs)
// with the same settings as the live ElyLock deploy (solc 0.8.20, paris, optimizer 200).
require('@nomicfoundation/hardhat-ethers')
require('@nomicfoundation/hardhat-chai-matchers')
require('@nomicfoundation/hardhat-verify')

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.20',
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris' },
  },
  paths: { sources: './contracts', tests: './test', cache: './cache', artifacts: './artifacts' },
  mocha: { timeout: 120000 },
  // Source verification only: no accounts are configured, so nothing can be signed or sent.
  networks: { elysium: { url: 'https://rpc.elysium.kinetiq.xyz', chainId: 99901 } },
  etherscan: {
    apiKey: { elysium: 'placeholder' }, // Blockscout needs no real key
    customChains: [
      {
        network: 'elysium',
        chainId: 99901,
        urls: { apiURL: 'https://elysium.kinetiq.xyz/api/verify', browserURL: 'https://elysium.kinetiq.xyz' },
      },
    ],
  },
}
