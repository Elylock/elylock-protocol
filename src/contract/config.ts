import { elyLockAbi } from './abi'

export { elysium } from '../config/chain'

// The contract address lives in ONE place: src/config/constants.ts
// (shared with functions/proof/[lockId].ts). Re-exported here for the app.
export {
  ELYLOCK_CONTRACT_ADDRESS,
  ELYLOCK_DEPLOY_BLOCK,
  ZERO_ADDRESS,
  DEAD_ADDRESS,
  isContractDeployed,
  SITE_URL,
} from '../config/constants'

// Deployment record: deployments/elysium-mainnet.json.

// Typed ABI generated from ElyLock.sol by scripts/compile.mjs. It is byte-identical to
// ElyLock.abi.json; `npm run build` fails if they ever drift (scripts/check-abi-sync.mjs).
export const ELYLOCK_ABI = elyLockAbi

// No hard-coded fee anywhere: every display and every transaction reads lockFee() live.
