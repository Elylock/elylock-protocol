// Pure model for the landing "live dashboard preview". No fetching, no invented numbers.
import { formatUnits } from 'viem'
import { isHeld, type LockView } from './explorerModel'
import type { DexInfo } from './dex'

export interface ActivityEvent {
  /** block timestamp (s) */
  t: number
  kind: 'lock' | 'burn'
}

export interface DayBucket {
  /** UTC midnight (s) */
  day: number
  locks: number
  burns: number
  /** cumulative locks + burns up to and including this day */
  cumulative: number
}

const DAY = 86400
export const dayStart = (t: number) => Math.floor(t / DAY) * DAY

/** Daily buckets from the first event (or `days` back) to `now`; empty days included so the axis is continuous. */
export function bucketActivity(events: ActivityEvent[], now: number, range: '7D' | '30D' | 'ALL'): DayBucket[] {
  const sorted = [...events].sort((a, b) => a.t - b.t)
  const today = dayStart(now)
  const first = sorted.length ? dayStart(sorted[0].t) : today
  const from = range === 'ALL' ? Math.min(first, today - 6 * DAY) : today - ((range === '7D' ? 7 : 30) - 1) * DAY
  const map = new Map<number, { locks: number; burns: number }>()
  let before = 0
  for (const e of sorted) {
    const d = dayStart(e.t)
    if (d < from) {
      before++
      continue
    }
    const b = map.get(d) ?? { locks: 0, burns: 0 }
    if (e.kind === 'lock') b.locks++
    else b.burns++
    map.set(d, b)
  }
  const out: DayBucket[] = []
  let cum = before
  for (let d = from; d <= today; d += DAY) {
    const b = map.get(d) ?? { locks: 0, burns: 0 }
    cum += b.locks + b.burns
    out.push({ day: d, ...b, cumulative: cum })
  }
  return out
}

export interface TokenValue {
  address: string
  symbol: string
  decimals: number
  decimalsKnown: boolean
  /** locked amount (LOCKED + CLAIMABLE) in raw units */
  amount: bigint
  usd?: number
  nextUnlock?: number
  locks: number
}

export interface LockedTotals {
  /** sum of price x amount over priced tokens only */
  usd: number
  pricedTokens: number
  heldTokens: number
  rows: TokenValue[]
}

/** Locked value per token (price from DexScreener x locked amount). Tokens without a price keep `usd` undefined. */
export function lockedTotals(views: LockView[], dex: Map<string, DexInfo>): LockedTotals {
  const m = new Map<string, TokenValue>()
  for (const l of views) {
    if (!isHeld(l.status)) continue
    const k = l.token.toLowerCase()
    const r = m.get(k) ?? { address: l.token, symbol: l.meta.symbol, decimals: l.meta.decimals, decimalsKnown: l.meta.decimalsKnown, amount: 0n, locks: 0 }
    r.amount += l.amount
    r.locks++
    if (l.status === 'LOCKED' && (r.nextUnlock === undefined || l.unlockTime < r.nextUnlock)) r.nextUnlock = l.unlockTime
    m.set(k, r)
  }
  let usd = 0
  let priced = 0
  for (const [k, r] of m) {
    const price = dex.get(k)?.priceUsd
    if (price !== undefined && r.decimalsKnown) {
      r.usd = Number(formatUnits(r.amount, r.decimals)) * price
      if (Number.isFinite(r.usd)) {
        usd += r.usd
        priced++
      } else r.usd = undefined
    }
  }
  const rows = [...m.values()].sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1) || b.locks - a.locks)
  return { usd, pricedTokens: priced, heldTokens: m.size, rows }
}

/** $1.2M, $48.3K, $912, $0.42 */
export function compactUsd(n: number): string {
  if (n >= 1000) return `$${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)}`
  if (n >= 100) return `$${Math.round(n).toLocaleString('en-US')}`
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const HOUR = 3600
const hourStart = (t: number) => Math.floor(t / HOUR) * HOUR

/** Hourly buckets from the hour of the first event to `now` (cumulative includes everything before). `day` holds the bucket start. */
export function bucketHourly(events: ActivityEvent[], now: number): DayBucket[] {
  const sorted = [...events].sort((a, b) => a.t - b.t)
  const end = hourStart(now)
  const from = sorted.length ? Math.min(hourStart(sorted[0].t), end - 5 * HOUR) : end - 5 * HOUR
  const map = new Map<number, { locks: number; burns: number }>()
  for (const e of sorted) {
    const h = hourStart(e.t)
    const b = map.get(h) ?? { locks: 0, burns: 0 }
    if (e.kind === 'lock') b.locks++
    else b.burns++
    map.set(h, b)
  }
  const out: DayBucket[] = []
  let cum = 0
  for (let h = from; h <= end; h += HOUR) {
    const b = map.get(h) ?? { locks: 0, burns: 0 }
    cum += b.locks + b.burns
    out.push({ day: h, ...b, cumulative: cum })
  }
  return out
}

export type ChartRange = '7D' | '30D' | 'ALL'

/**
 * Picks the resolution so young data never renders as one spike at the edge: when the data (inside the chosen window)
 * spans 3 days or less, the chart switches to hourly buckets from the first event; otherwise daily buckets.
 */
export function autoBuckets(events: ActivityEvent[], now: number, range: ChartRange): { buckets: DayBucket[]; unit: 'hour' | 'day' } {
  const first = events.length ? Math.min(...events.map((e) => e.t)) : now
  const windowStart = range === 'ALL' ? 0 : now - (range === '7D' ? 7 : 30) * DAY
  const spanSec = now - Math.max(first, windowStart)
  if (spanSec <= 3 * DAY) {
    const inWindow = events.filter((e) => e.t >= windowStart)
    // cumulative must still include events before the window
    const before = events.length - inWindow.length
    const b = bucketHourly(inWindow, now).map((x) => ({ ...x, cumulative: x.cumulative + before }))
    return { buckets: b, unit: 'hour' }
  }
  return { buckets: bucketActivity(events, now, range), unit: 'day' }
}

/** Default range: show everything since launch while the protocol is younger than a week, otherwise the last 30 days. */
export function defaultRange(events: ActivityEvent[], now: number): ChartRange {
  const first = events.length ? Math.min(...events.map((e) => e.t)) : now
  return now - first < 7 * DAY ? 'ALL' : '30D'
}
