// Pure model for token vesting. Mirrors VestingContract._vested() exactly (no fetching, no clock reads),
// so the UI can tick over without refetching. All times are unix seconds, all amounts are bigint base units.

export interface VestingSchedule {
  totalAmount: bigint
  claimedAmount: bigint
  startTime: bigint
  cliffDuration: bigint
  periodDuration: bigint
  numPeriods: bigint
  revoked: boolean
}

export type ScheduleStatus = 'pending' | 'active' | 'completed' | 'revoked'

const ZERO = 0n

/** Tokens vested so far (claimed or not). A revoked schedule is frozen at its (reduced) totalAmount. */
export function vestedAmount(s: VestingSchedule, nowSeconds: number | bigint): bigint {
  const now = BigInt(nowSeconds)
  if (s.revoked) return s.totalAmount
  if (s.periodDuration <= ZERO || s.numPeriods <= ZERO) return ZERO
  if (now < s.startTime + s.cliffDuration) return ZERO
  const periods = (now - s.startTime) / s.periodDuration
  if (periods >= s.numPeriods) return s.totalAmount
  return (s.totalAmount * periods) / s.numPeriods
}

/** Tokens the beneficiary can claim right now: vested minus already claimed (never negative). */
export function claimableAmount(s: VestingSchedule, nowSeconds: number | bigint): bigint {
  const c = vestedAmount(s, nowSeconds) - s.claimedAmount
  return c > ZERO ? c : ZERO
}

/**
 * Timestamp (unix seconds) of the next vesting step, or null when nothing more will vest
 * (revoked, or every period has elapsed). Inside the cliff, the next step is the cliff end when
 * at least one period has accrued by then, otherwise the first period boundary.
 */
export function nextUnlockTime(s: VestingSchedule, nowSeconds: number | bigint): bigint | null {
  const now = BigInt(nowSeconds)
  if (s.revoked || s.periodDuration <= ZERO || s.numPeriods <= ZERO) return null
  const end = s.startTime + s.periodDuration * s.numPeriods
  if (now >= end) return null
  const cliffEnd = s.startTime + s.cliffDuration
  if (now < cliffEnd) {
    // Periods accrued by the end of the cliff are released at once at cliffEnd; if none have
    // accrued yet, the first release is the first period boundary.
    return cliffEnd - s.startTime >= s.periodDuration ? cliffEnd : s.startTime + s.periodDuration
  }
  const elapsedPeriods = (now - s.startTime) / s.periodDuration
  return s.startTime + (elapsedPeriods + 1n) * s.periodDuration
}

/**
 * 'revoked'   : creator revoked it.
 * 'pending'   : nothing has vested yet (before start / inside the cliff / before the first period).
 * 'completed' : everything has vested.
 * 'active'    : vesting in progress.
 */
export function scheduleStatus(s: VestingSchedule, nowSeconds: number | bigint): ScheduleStatus {
  if (s.revoked) return 'revoked'
  const vested = vestedAmount(s, nowSeconds)
  if (vested >= s.totalAmount && s.totalAmount > ZERO) return 'completed'
  if (vested === ZERO) return 'pending'
  return 'active'
}
