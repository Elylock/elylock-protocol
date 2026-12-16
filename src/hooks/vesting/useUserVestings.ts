import { useMemo } from 'react'
import { useReadContract, useReadContracts } from 'wagmi'
import { ZERO_ADDRESS } from '../../config/constants'
import { vestingContract, vestingReady } from '../../contract/vestingConfig'
import type { VestingSchedule } from '../../lib/vestingModel'

/** One schedule as returned by getVesting(), field names and order as in VestingContract.Vesting. */
export interface VestingRecord extends VestingSchedule {
  id: bigint
  token: `0x${string}`
  beneficiary: `0x${string}`
  revocable: boolean
  creator: `0x${string}`
}

/** getUserVestings(wallet) -> getVesting(id) for each (batched through Multicall3), newest first. */
export function useUserVestings(wallet?: `0x${string}`) {
  const enabled = vestingReady && !!wallet
  const idsQ = useReadContract({
    ...vestingContract,
    functionName: 'getUserVestings',
    args: [wallet ?? ZERO_ADDRESS],
    query: { enabled, refetchInterval: 30_000 },
  })
  const ids = useMemo(() => (idsQ.data ? [...idsQ.data] : []), [idsQ.data])

  const listQ = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...vestingContract, functionName: 'getVesting', args: [id] }) as const),
    query: { enabled: enabled && ids.length > 0, refetchInterval: 30_000, structuralSharing: true },
  })

  const schedules = useMemo<VestingRecord[]>(
    () => (listQ.data ? [...(listQ.data as readonly VestingRecord[])].sort((a, b) => (a.id < b.id ? 1 : -1)) : []),
    [listQ.data],
  )

  return {
    schedules,
    isLoading: enabled && (idsQ.isLoading || (ids.length > 0 && listQ.isLoading)),
    isError: idsQ.isError || listQ.isError,
    refetch: () => {
      void idsQ.refetch()
      void listQ.refetch()
    },
  }
}
