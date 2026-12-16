// Pure helpers for the "create vesting" form: units, limits (mirroring VestingContract.sol) and previews
// built on vestingModel. No React, no network, no clock reads (callers pass `now`).
import { nextUnlockTime, vestedAmount, type VestingSchedule } from './vestingModel'

export const MAX_PERIODS = 1000
/** VestingContract.MAX_DURATION: 36500 days. Bounds the start offset, one period and the whole schedule. */
export const MAX_DURATION = 36500 * 86400
/** The start must still be in the future when the tx is mined: require a small lead at submit time. */
export const MIN_START_LEAD = 120

export type UnitId = 'minute' | 'day' | 'week' | 'month'
export const UNITS: { id: UnitId; label: string; seconds: number }[] = [
  // Short unit for local runs only: Vite replaces the flag with `false` in production builds.
  ...(import.meta.env.DEV ? [{ id: 'minute' as const, label: 'Minute(s)', seconds: 60 }] : []),
  { id: 'day', label: 'Day(s)', seconds: 86400 },
  { id: 'week', label: 'Week(s)', seconds: 7 * 86400 },
  { id: 'month', label: 'Month(s) (30 days)', seconds: 30 * 86400 },
]
export const unitSeconds = (u: UnitId) => UNITS.find((x) => x.id === u)!.seconds

/** Whole non-negative integer from a text field; null when empty / invalid / absurdly large. */
export function parseCount(s: string): number | null {
  const t = s.trim()
  if (!/^\d{1,9}$/.test(t)) return null
  return Number(t)
}

export interface VestingFormValues {
  startTime: number | null // unix seconds
  cliffCount: string
  cliffUnit: UnitId
  periodCount: string
  periodUnit: UnitId
  numPeriods: string
}

export interface VestingTiming {
  start: number
  cliff: number
  period: number
  n: number
}

export type TimingErrors = Partial<Record<'start' | 'cliff' | 'period' | 'periods', string>>

/** Validates the timing fields with the contract's rules. `now` is unix seconds. */
export function validateTiming(v: VestingFormValues, now: number): { timing?: VestingTiming; errors: TimingErrors } {
  const errors: TimingErrors = {}
  if (v.startTime === null || !Number.isFinite(v.startTime)) errors.start = 'Pick a start date and time.'
  else if (v.startTime < now + MIN_START_LEAD) errors.start = 'Start must be at least 2 minutes from now (the contract rejects a start in the past).'
  else if (v.startTime > now + MAX_DURATION) errors.start = 'Start is too far in the future (max 100 years).'

  const cliffN = parseCount(v.cliffCount)
  const cliff = cliffN === null ? null : cliffN * unitSeconds(v.cliffUnit)
  if (cliff === null) errors.cliff = 'Enter a whole number (0 for no cliff).'

  const periodN = parseCount(v.periodCount)
  const period = periodN === null ? null : periodN * unitSeconds(v.periodUnit)
  if (period === null || periodN === 0) errors.period = 'Period length must be at least 1.'
  else if (period > MAX_DURATION) errors.period = 'A single period can be at most 100 years.'

  const n = parseCount(v.numPeriods)
  if (n === null || n < 1 || n > MAX_PERIODS) errors.periods = `Number of periods must be a whole number from 1 to ${MAX_PERIODS}.`

  if (!errors.period && !errors.periods && period !== null && n !== null) {
    const span = period * n
    if (span > MAX_DURATION) errors.periods = 'The whole schedule can be at most 100 years long.'
    else if (cliff !== null && cliff > span) errors.cliff = 'The cliff cannot be longer than the whole schedule.'
  }

  if (Object.keys(errors).length || v.startTime === null || cliff === null || period === null || n === null) return { errors }
  return { errors, timing: { start: v.startTime, cliff, period, n } }
}

export interface VestingPreview {
  perPeriod: bigint
  /** The last period also releases any rounding remainder. */
  remainder: bigint
  firstUnlock: number
  /** Tokens released at the first unlock (several periods at once when the cliff spans more than one). */
  atFirstUnlock: bigint
  periodsAtFirstUnlock: number
  end: number
}

/** Preview of a schedule for `amount` (base units) using the same maths as the contract. */
export function previewVesting(amount: bigint, t: VestingTiming): VestingPreview {
  const s: VestingSchedule = {
    totalAmount: amount,
    claimedAmount: 0n,
    startTime: BigInt(t.start),
    cliffDuration: BigInt(t.cliff),
    periodDuration: BigInt(t.period),
    numPeriods: BigInt(t.n),
    revoked: false,
  }
  const first = nextUnlockTime(s, t.start - 1) ?? s.startTime + s.periodDuration
  const atFirst = vestedAmount(s, first)
  const perPeriod = amount / BigInt(t.n)
  return {
    perPeriod,
    remainder: amount - perPeriod * BigInt(t.n),
    firstUnlock: Number(first),
    atFirstUnlock: atFirst,
    periodsAtFirstUnlock: perPeriod > 0n ? Number(atFirst / perPeriod) : t.n === 1 ? 1 : 0,
    end: t.start + t.period * t.n,
  }
}

/** yyyy-MM-ddTHH:mm in the browser's local time, for <input type="datetime-local">. */
export function toLocalInput(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Local datetime-local string back to unix seconds (null when empty / invalid). */
export function fromLocalInput(s: string): number | null {
  if (!s) return null
  const ms = new Date(s).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

/** "every 7 days" / "every 2 weeks" style label for a period length in seconds. */
export function describePeriod(seconds: number): string {
  const day = 86400
  if (seconds % (30 * day) === 0) return `${seconds / (30 * day)} month${seconds === 30 * day ? '' : 's'} (30-day)`
  if (seconds % (7 * day) === 0) return `${seconds / (7 * day)} week${seconds === 7 * day ? '' : 's'}`
  if (seconds % day === 0) return `${seconds / day} day${seconds === day ? '' : 's'}`
  return `${seconds} sec`
}
