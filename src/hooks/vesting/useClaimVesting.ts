import { useCallback } from 'react'
import { useWriteContract } from 'wagmi'
import { vestingContract } from '../../contract/vestingConfig'
import { useVestingTx } from './useVestingTx'

/** claim(id): beneficiary only. Releases every vested, unclaimed portion. Resolves to the tx hash. */
export function useClaimVesting() {
  const { writeContractAsync } = useWriteContract()
  const tx = useVestingTx()
  const { run } = tx
  const claim = useCallback(
    (id: bigint) =>
      run(
        () => writeContractAsync({ ...vestingContract, functionName: 'claim', args: [id] }),
        (r) => r.transactionHash,
      ),
    [run, writeContractAsync],
  )
  return { claim, phase: tx.phase, txHash: tx.txHash, error: tx.error, reset: tx.reset, busy: tx.busy }
}
