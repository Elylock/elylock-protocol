import { useCallback } from 'react'
import { erc20Abi, isAddress, parseEventLogs } from 'viem'
import { useAccount, useConfig, useReadContract, useWriteContract } from 'wagmi'
import { readContract } from 'wagmi/actions'
import { elysium } from '../../config/chain'
import { ZERO_ADDRESS } from '../../config/constants'
import { VESTING_ABI, VESTING_ADDRESS, vestingContract, vestingReady } from '../../contract/vestingConfig'
import { useVestingTx } from './useVestingTx'

export interface CreateVestingParams {
  token: `0x${string}`
  beneficiary: `0x${string}`
  amount: bigint
  startTime: bigint
  cliffDuration: bigint
  periodDuration: bigint
  numPeriods: bigint
  revocable: boolean
}

class AlreadyApproved extends Error {}

/** Allowance of `token` from the connected wallet to the VESTING contract (not ElyLock). */
export function useVestingAllowance(token?: string) {
  const { address } = useAccount()
  const valid = !!token && isAddress(token)
  const q = useReadContract({
    address: valid ? (token as `0x${string}`) : undefined,
    abi: erc20Abi,
    chainId: elysium.id,
    functionName: 'allowance',
    args: [address ?? ZERO_ADDRESS, VESTING_ADDRESS],
    query: { enabled: vestingReady && valid && !!address, refetchInterval: 15_000 },
  })
  return { allowance: typeof q.data === 'bigint' ? q.data : undefined, refetch: q.refetch }
}

/**
 * Write side of "create vesting": approve (only when the allowance is short) -> createVesting (payable, fee in HYPE).
 * Reads the allowance and vestingFee() fresh right before sending; never uses a cached or hard-coded fee.
 */
export function useCreateVesting() {
  const config = useConfig()
  const { address } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const tx = useVestingTx()
  const { run, reset } = tx

  /** Sends approve() only if the current allowance is below `amount`. Resolves to true when a tx was sent. */
  const approveIfNeeded = useCallback(
    async (token: `0x${string}`, amount: bigint) => {
      let sent = false
      try {
        await run(async () => {
          const current = await readContract(config, {
            address: token,
            abi: erc20Abi,
            chainId: elysium.id,
            functionName: 'allowance',
            args: [address ?? ZERO_ADDRESS, VESTING_ADDRESS],
          })
          if (current >= amount) throw new AlreadyApproved()
          sent = true
          return writeContractAsync({ address: token, abi: erc20Abi, functionName: 'approve', args: [VESTING_ADDRESS, amount], chainId: elysium.id })
        })
      } catch (e) {
        if (!(e instanceof AlreadyApproved)) throw e
        reset() // allowance was already enough: nothing to send, nothing to show
      }
      return sent
    },
    [run, reset, config, address, writeContractAsync],
  )

  /** createVesting(...) with value = live vestingFee(). Returns the new vesting id parsed from VestingCreated. */
  const create = useCallback(
    (p: CreateVestingParams) =>
      run(
        async () => {
          const fee = await readContract(config, { ...vestingContract, functionName: 'vestingFee' })
          return writeContractAsync({
            ...vestingContract,
            functionName: 'createVesting',
            args: [p.token, p.beneficiary, p.amount, p.startTime, p.cliffDuration, p.periodDuration, p.numPeriods, p.revocable],
            value: fee,
          })
        },
        (receipt) => {
          const [ev] = parseEventLogs({ abi: VESTING_ABI, eventName: 'VestingCreated', logs: receipt.logs })
          if (!ev) throw new Error('Vesting confirmed but the VestingCreated event was not found.')
          return { id: ev.args.vestingId as bigint, hash: receipt.transactionHash }
        },
      ),
    [run, config, writeContractAsync],
  )

  return { approveIfNeeded, create, phase: tx.phase, txHash: tx.txHash, error: tx.error, reset: tx.reset, busy: tx.busy }
}
