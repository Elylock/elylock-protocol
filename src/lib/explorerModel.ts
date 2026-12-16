// Pure model for the explorer: lock records -> views, stats, per-token aggregates, search/filter/sort.
// No fetching here. Everything is derived from live contract reads (see hooks/useExplorerData.ts).
import { isAddress } from 'viem'
import { deriveStatus, type LockStatus } from './status'
import type { DexInfo } from './dex'
import { ELYLOCK_TOKEN_CA } from '../config/constants'

export interface LockRecord {
  id: bigint
  owner: `0x${string}`
  token: `0x${string}`
  amount: bigint
  unlockTime: number
  burned: boolean
  withdrawn: boolean
  label: string
}

export interface TokenMeta {
  address: `0x${string}`
  symbol: string
  name: string
  decimals: number
  decimalsKnown: boolean
  totalSupply?: bigint
}

export interface LockView extends LockRecord {
  status: LockStatus
  meta: TokenMeta
}

export const DAY = 86400
export const SOON_WINDOW = 30 * DAY

export const unknownMeta = (address: `0x${string}`): TokenMeta => ({ address, symbol: 'TOKEN', name: '', decimals: 0, decimalsKnown: false })

export function toViews(records: LockRecord[], metas: Map<string, TokenMeta>, now: number): LockView[] {
  return records.map((r) => ({ ...r, status: deriveStatus(r, now), meta: metas.get(r.token.toLowerCase()) ?? unknownMeta(r.token) }))
}

/** Locked or claimable = tokens still held by the contract. */
export const isHeld = (s: LockStatus) => s === 'LOCKED' || s === 'CLAIMABLE'

/** LOCKED with the unlock date inside the next 30 days. */
export const isUnlockingSoon = (l: { status: LockStatus; unlockTime: number }, now: number) =>
  l.status === 'LOCKED' && l.unlockTime - now <= SOON_WINDOW

export interface ChainStats {
  totalLocks: number
  activeLocks: number
  unlockingSoon: number
  totalBurns: number
  uniqueTokens: number
}

export function computeStats(views: LockView[], totalLocks: number, now: number): ChainStats {
  let active = 0
  let soon = 0
  let burns = 0
  const tokens = new Set<string>()
  for (const l of views) {
    tokens.add(l.token.toLowerCase())
    if (isHeld(l.status)) active++
    if (isUnlockingSoon(l, now)) soon++
    if (l.status === 'BURNED') burns++
  }
  return { totalLocks, activeLocks: active, unlockingSoon: soon, totalBurns: burns, uniqueTokens: tokens.size }
}

export interface TokenAggregate {
  meta: TokenMeta
  locks: number
  lockedAmount: bigint // LOCKED + CLAIMABLE
  burnedAmount: bigint
  lockedPct?: number // 0..100, of total supply
  burnedPct?: number
  nextUnlock?: number // earliest unlock among LOCKED
  newestId: bigint
  active: number
}

export function aggregateTokens(views: LockView[]): TokenAggregate[] {
  const m = new Map<string, TokenAggregate>()
  for (const l of views) {
    const k = l.token.toLowerCase()
    const a = m.get(k) ?? { meta: l.meta, locks: 0, lockedAmount: 0n, burnedAmount: 0n, newestId: 0n, active: 0 }
    a.meta = l.meta
    a.locks++
    if (l.id > a.newestId) a.newestId = l.id
    if (isHeld(l.status)) {
      a.lockedAmount += l.amount
      a.active++
    }
    if (l.status === 'BURNED') a.burnedAmount += l.amount
    if (l.status === 'LOCKED' && (a.nextUnlock === undefined || l.unlockTime < a.nextUnlock)) a.nextUnlock = l.unlockTime
    m.set(k, a)
  }
  const pct = (part: bigint, total?: bigint) => (total && total > 0n ? Number((part * 1_000_000n) / total) / 10_000 : undefined)
  return [...m.values()].map((a) => ({ ...a, lockedPct: pct(a.lockedAmount, a.meta.totalSupply), burnedPct: pct(a.burnedAmount, a.meta.totalSupply) }))
}

export type Filter = 'ALL' | 'LOCKED' | 'SOON' | 'CLAIMABLE' | 'UNLOCKED' | 'BURNED'
export type Sort = 'NEWEST' | 'OLDEST' | 'UNLOCK_SOONEST' | 'LARGEST'

/** Search by token address, owner address, lock ID, or (text) symbol / name / label. */
export function matchesQuery(l: LockView, q: string): boolean {
  const s = q.trim()
  if (!s) return true
  if (isAddress(s, { strict: false })) {
    const a = s.toLowerCase()
    return l.token.toLowerCase() === a || l.owner.toLowerCase() === a
  }
  const id = s.replace(/^#/, '')
  if (/^\d+$/.test(id)) return l.id.toString() === id
  const t = s.toLowerCase()
  return l.meta.symbol.toLowerCase().includes(t) || l.meta.name.toLowerCase().includes(t) || l.label.toLowerCase().includes(t)
}

export function matchesFilter(l: LockView, f: Filter, now: number): boolean {
  switch (f) {
    case 'ALL': return true
    case 'LOCKED': return l.status === 'LOCKED'
    case 'SOON': return isUnlockingSoon(l, now)
    case 'CLAIMABLE': return l.status === 'CLAIMABLE'
    case 'UNLOCKED': return l.status === 'UNLOCKED'
    case 'BURNED': return l.status === 'BURNED'
  }
}

export function filterCounts(views: LockView[], now: number): Record<Filter, number> {
  const c: Record<Filter, number> = { ALL: views.length, LOCKED: 0, SOON: 0, CLAIMABLE: 0, UNLOCKED: 0, BURNED: 0 }
  for (const l of views) {
    if (l.status === 'LOCKED') c.LOCKED++
    if (isUnlockingSoon(l, now)) c.SOON++
    if (l.status === 'CLAIMABLE') c.CLAIMABLE++
    if (l.status === 'UNLOCKED') c.UNLOCKED++
    if (l.status === 'BURNED') c.BURNED++
  }
  return c
}

/** Largest = % of supply when known, otherwise raw amount (tokens with different decimals are not comparable). */
export const pctOfSupply = (l: LockView) =>
  l.meta.totalSupply && l.meta.totalSupply > 0n ? Number((l.amount * 1_000_000n) / l.meta.totalSupply) / 10_000 : -1

export function sortViews(views: LockView[], sort: Sort): LockView[] {
  const v = [...views]
  switch (sort) {
    case 'NEWEST': return v.sort((a, b) => (a.id < b.id ? 1 : -1))
    case 'OLDEST': return v.sort((a, b) => (a.id < b.id ? -1 : 1))
    case 'UNLOCK_SOONEST':
      // Held locks first by unlock date; settled ones last.
      return v.sort((a, b) => {
        const ah = isHeld(a.status) ? 0 : 1
        const bh = isHeld(b.status) ? 0 : 1
        return ah - bh || a.unlockTime - b.unlockTime
      })
    case 'LARGEST': return v.sort((a, b) => pctOfSupply(b) - pctOfSupply(a) || (a.amount < b.amount ? 1 : -1))
  }
}

export interface RankedToken {
  agg: TokenAggregate
  dex?: DexInfo
}

/**
 * Landing leaderboard: only tokens with an ACTIVE lock; priced tokens first by market cap (desc),
 * then unpriced tokens by % locked (desc). Never invents a price.
 */
export function rankTokens(aggs: TokenAggregate[], dex: Map<string, DexInfo>, limit = 10): RankedToken[] {
  const rows = aggs.filter((a) => a.active > 0).map((agg) => ({ agg, dex: dex.get(agg.meta.address.toLowerCase()) }))
  const priced = rows.filter((r) => r.dex?.marketCap !== undefined).sort((a, b) => (b.dex!.marketCap as number) - (a.dex!.marketCap as number))
  const unpriced = rows.filter((r) => r.dex?.marketCap === undefined).sort((a, b) => (b.agg.lockedPct ?? -1) - (a.agg.lockedPct ?? -1))
  return pinElylock([...priced, ...unpriced], (r) => r.agg.meta).slice(0, limit)
}

/** Pins $ELYLOCK to row #1 (matched by configured CA, else symbol), keeping all other rows' relative order. */
export function pinElylock<T>(rows: T[], meta: (r: T) => { address: string; symbol: string }): T[] {
  const ca = ELYLOCK_TOKEN_CA?.toLowerCase()
  const isEly = (r: T) => {
    const m = meta(r)
    return ca ? m.address.toLowerCase() === ca : m.symbol.replace(/^\$/, '').toUpperCase() === 'ELYLOCK'
  }
  const i = rows.findIndex(isEly)
  if (i <= 0) return rows
  return [rows[i], ...rows.slice(0, i), ...rows.slice(i + 1)]
}
