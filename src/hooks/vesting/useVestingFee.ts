import { useReadContract } from 'wagmi'
import { vestingContract, vestingReady } from '../../contract/vestingConfig'

/** Live vestingFee() in wei. `undefined` while loading or while the contract is not deployed. */
export function useVestingFee() {
  const q = useReadContract({
    ...vestingContract,
    functionName: 'vestingFee',
    query: { enabled: vestingReady, refetchInterval: 60_000 },
  })
  return { fee: typeof q.data === 'bigint' ? q.data : undefined, isLoading: q.isLoading, isError: q.isError }
}
