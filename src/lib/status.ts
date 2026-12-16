export type LockStatus = 'LOCKED' | 'CLAIMABLE' | 'UNLOCKED' | 'BURNED'

export interface LockData {
  owner: `0x${string}`
  token: `0x${string}`
  amount: bigint
  unlockTime: bigint
  burned: boolean
  withdrawn: boolean
  label: string
}

/** Mirrors getLockStatus() in the contract, so the UI ticks over without a refetch. */
export function deriveStatus(l: Pick<LockData, 'burned' | 'withdrawn'> & { unlockTime: bigint | number }, now: number): LockStatus {
  if (l.burned) return 'BURNED'
  if (l.withdrawn) return 'UNLOCKED'
  if (now >= Number(l.unlockTime)) return 'CLAIMABLE'
  return 'LOCKED'
}
