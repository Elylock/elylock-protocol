import { isAddress } from 'viem'
import { elysium } from '../config/chain'
import { VESTING_CONTRACT_ADDRESS, VESTING_DEPLOY_BLOCK, isVestingDeployed } from '../config/constants'
import { vestingAbi } from './vestingAbi'

export { elysium, VESTING_DEPLOY_BLOCK }

export const VESTING_ABI = vestingAbi

/** The vesting contract address, typed for viem/wagmi. Only ever used when `vestingReady` is true. */
export const VESTING_ADDRESS = VESTING_CONTRACT_ADDRESS as `0x${string}`

/** Deployed flag AND a well-formed address: every read/write against the vesting contract is gated on this. */
export const vestingReady: boolean = isVestingDeployed && isAddress(VESTING_CONTRACT_ADDRESS)

/** Spread into wagmi/viem calls: `{ ...vestingContract, functionName: 'getVesting', args: [id] }`. */
export const vestingContract = { address: VESTING_ADDRESS, abi: VESTING_ABI, chainId: elysium.id } as const

export const NOT_DEPLOYED_MSG = 'The vesting contract is not deployed yet.'
// Contract limits (MAX_DURATION, MAX_PERIODS) are mirrored in src/lib/vestingForm.ts.
