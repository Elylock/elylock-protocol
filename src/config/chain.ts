// The chain is defined by hand on purpose; do not replace it with an import from viem/chains.
// viem/chains has an 'elysiumTestnet', but that is a DIFFERENT chain (Vulcan Forged, chainId 1338/1339).
import { defineChain } from 'viem'
import { ELYSIUM_CHAIN_ID, ELYSIUM_OFFICIAL_RPC, ELYSIUM_RPC_URLS, EXPLORER_URL } from './constants'

export const elysium = defineChain({
  id: ELYSIUM_CHAIN_ID,
  name: 'Elysium',
  nativeCurrency: {
    decimals: 18,
    name: 'HYPE',
    symbol: 'HYPE',
  },
  rpcUrls: {
    // `default.http[0]` is what wallets receive in wallet_addEthereumChain → keep the official RPC first.
    default: { http: [ELYSIUM_OFFICIAL_RPC] },
    public: { http: [...ELYSIUM_RPC_URLS] },
  },
  blockExplorers: {
    default: { name: 'Elysium Explorer', url: EXPLORER_URL },
  },
  // Canonical Multicall3 is deployed on Elysium (checked via eth_getCode): lets viem/wagmi batch reads.
  contracts: {
    multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' },
  },
})

/** Params for wallet_addEthereumChain, so wallets never auto-fill a different "Elysium". */
export const ELYSIUM_ADD_CHAIN_PARAMS = {
  chainName: 'Elysium',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: [ELYSIUM_OFFICIAL_RPC],
  blockExplorerUrls: [EXPLORER_URL],
  iconUrls: ['https://elylock.com/brand/logo-512.png'],
}

export { EXPLORER_URL, explorerTx, explorerAddress, explorerToken } from './constants'
