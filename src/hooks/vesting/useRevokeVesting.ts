import { useCallback } from 'react'
import { useWriteContract } from 'wagmi'
import { vestingContract } from '../../contract/vestingConfig'
import { useVestingTx } from './useVestingTx'

/** revoke(id): creator only, revocable schedules only. Returns unvested tokens to the creator. */
export function useRevokeVesting() {
  const { writeContractAsync } = useWriteContract()
  const tx = useVestingTx()
  const { run } = tx
  const revoke = useCallback(
    (id: bigint) =>
      run(
        () => writeContractAsync({ ...vestingContract, functionName: 'revoke', args: [id] }),
        (r) => r.transactionHash,
      ),
    [run, writeContractAsync],
  )
  return { revoke, phase: tx.phase, txHash: tx.txHash, error: tx.error, reset: tx.reset, busy: tx.busy }
}
