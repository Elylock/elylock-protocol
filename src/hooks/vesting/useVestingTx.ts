import { useCallback, useState } from 'react'
import type { Hash } from 'viem'
import { useConfig } from 'wagmi'
import { waitForTransactionReceipt } from 'wagmi/actions'
import { elysium } from '../../config/chain'
import { NOT_DEPLOYED_MSG, vestingReady } from '../../contract/vestingConfig'
import { readableError, type TxPhase } from '../useLock'

export type { TxPhase }

/**
 * Shared transaction runner for the vesting hooks (same shape as useLock): idle -> wallet -> pending -> done | error.
 * Refuses to run while the vesting contract is not deployed, so a tx can never go to an empty address.
 */
export function useVestingTx() {
  const config = useConfig()
  const [phase, setPhase] = useState<TxPhase>('idle')
  const [txHash, setTxHash] = useState<Hash>()
  const [error, setError] = useState<string>()

  const run = useCallback(
    async <T,>(send: () => Promise<Hash>, after?: (r: Awaited<ReturnType<typeof waitForTransactionReceipt>>) => T) => {
      setError(undefined)
      if (!vestingReady) {
        setError(NOT_DEPLOYED_MSG)
        setPhase('error')
        throw new Error(NOT_DEPLOYED_MSG)
      }
      setPhase('wallet')
      try {
        const hash = await send()
        setTxHash(hash)
        setPhase('pending')
        const receipt = await waitForTransactionReceipt(config, { hash, chainId: elysium.id })
        if (receipt.status !== 'success') throw new Error('Transaction reverted on-chain.')
        setPhase('done')
        return after ? after(receipt) : (undefined as T)
      } catch (e) {
        setError(readableError(e))
        setPhase('error')
        throw e
      }
    },
    [config],
  )

  const reset = useCallback(() => {
    setPhase('idle')
    setError(undefined)
    setTxHash(undefined)
  }, [])

  return { run, phase, txHash, error, reset, busy: phase === 'wallet' || phase === 'pending' }
}
