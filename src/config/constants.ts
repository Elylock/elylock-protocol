// Single source of truth for chain + contract constants.
// Dependency-free on purpose: imported by the React app AND by the Cloudflare Pages
// Functions in /functions (bundled separately by wrangler).

// ===== CHAIN: Elysium mainnet =====
// NOTE: viem/chains exports an `elysiumTestnet` — that is Vulcan Forged (chain 1338/1339). Never use it.
export const ELYSIUM_CHAIN_ID = 99901 // 0x1863d
export const ELYSIUM_CHAIN_ID_HEX = '0x1863d'

/**
 * Official RPC first, then community RPCs (each verified to return eth_chainId 0x1863d).
 * rpc.eleos.fun was removed: it answers HTTP 429 under normal load (a console error in every browser).
 * rpc-elysium.perpme.fun times out intermittently, so it is last.
 */
export const ELYSIUM_RPC_URLS = [
  'https://rpc.elysium.kinetiq.xyz', // official
  'https://node.eleos.fun',
  'https://rpc-elysium.perpme.fun',
] as const
export const ELYSIUM_OFFICIAL_RPC = ELYSIUM_RPC_URLS[0]

/** Official explorer. Pages: /address/<addr>, /tx/<hash> (no /explorer prefix). */
export const EXPLORER_URL = 'https://elysium.kinetiq.xyz'
export const explorerTx = (hash: string) => `${EXPLORER_URL}/tx/${hash}`
export const explorerAddress = (addr: string) => `${EXPLORER_URL}/address/${addr}`
/** Token contracts use the address page. */
export const explorerToken = explorerAddress

// ===== CONTRACT =====
// Deployed 2026-11-10 (see deployments/elysium-mainnet.json). This is the ONLY place to change it
// (the app and functions/proof both read it from here).
export const ELYLOCK_CONTRACT_ADDRESS = '0x97c850a9f8a02BC248f9d986F6840Ca0df51Dfc7' as const

// Block the contract was deployed at: LockCreated lookups ("View on Explorer") start here.
export const ELYLOCK_DEPLOY_BLOCK = 3630102n

// ===== VESTING CONTRACT (src/contract/VestingContract.sol) =====
// Every vesting read and write is gated on `isVestingDeployed` (see src/contract/vestingConfig.ts).
export const VESTING_CONTRACT_ADDRESS = '0xd05aAC0Add4217CF7B784F6B950e6E9Af0FA1DD8'
export const VESTING_DEPLOY_BLOCK = 16020140
export const isVestingDeployed: boolean = true

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const
export const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD' as const
export const isContractDeployed = ELYLOCK_CONTRACT_ADDRESS.toLowerCase() !== ZERO_ADDRESS

export const SITE_URL = 'https://elylock.com'

/**
 * Blockscout's token API (/api/v2/tokens) is blocked for browsers (no CORS headers, bot checkpoint), so it is off.
 * Turn on only if it ever becomes reachable (e.g. via a Pages Function proxy). Holder counts stay hidden meanwhile.
 */
export const BLOCKSCOUT_TOKEN_API_ENABLED = false

// ===== SOCIAL =====
export const X_HANDLE = '@Enter_Elylock'
export const X_URL = 'https://x.com/Enter_Elylock'

// ===== LANDING =====
/**
 * Optional: show ONE real lock in the landing hero. `null` = no card (the hero is centered around the live stats).
 * Set to an existing lock id once the lock exists, e.g. the ELYLOCK token lock: `export const FEATURED_LOCK_ID: number | null = 12`.
 * The card is read live from the contract; if the id does not exist it renders nothing (never placeholder data).
 */
export const FEATURED_LOCK_ID: number | null = null

// ===== $ELYLOCK TOKEN =====
/** Token contract address shown in the landing contract bar. `null` = nothing is rendered. Must be 0x + 40 hex characters. */
export const ELYLOCK_TOKEN_CA: string | null = null
