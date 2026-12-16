// Public API v1 (/api/v1): pure formatters + input validation. No network, no Cloudflare globals,
// so it is unit-tested by scripts/test-api.ts and shared by every handler in functions/api/v1.
import { formatUnits, getAddress, isAddress } from 'viem'
import { ELYSIUM_CHAIN_ID, explorerAddress, explorerTx, ELYLOCK_CONTRACT_ADDRESS } from '../config/constants.ts'
import { cleanText } from '../lib/sanitize.ts'

export type ApiStatus = 'LOCKED' | 'CLAIMABLE' | 'UNLOCKED' | 'BURNED'
export const API_STATUSES: readonly ApiStatus[] = ['LOCKED', 'CLAIMABLE', 'UNLOCKED', 'BURNED']
export const MAX_LIMIT = 100
export const DEFAULT_LIMIT = 20

/** Raw on-chain lock, JSON-safe (bigints as decimal strings) so it can sit in the Cache API. */
export interface RawLock {
  id: number
  owner: string
  token: string
  amount: string
  unlockTime: number
  burned: boolean
  withdrawn: boolean
  label: string
  /** From the LockCreated log; null when logs were unavailable. */
  lockedAt: number | null
  createdTx: string | null
}

export interface RawToken {
  address: string
  name: string | null
  symbol: string | null
  decimals: number | null
  totalSupply: string | null
}

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// ---------- validation ----------

/** Accepts an all-lowercase/all-uppercase address or a correctly checksummed one; returns the checksum form. */
export function parseAddress(input: unknown, field = 'address'): `0x${string}` {
  const s = String(input ?? '').trim()
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) throw new ApiError(400, 'INVALID_ADDRESS', `${field} must be a 0x-prefixed 20-byte hex address`)
  const lowerOrUpper = s.slice(2) === s.slice(2).toLowerCase() || s.slice(2) === s.slice(2).toUpperCase()
  if (!lowerOrUpper && !isAddress(s, { strict: true })) throw new ApiError(400, 'INVALID_ADDRESS', `${field} has an invalid checksum`)
  return getAddress(s.toLowerCase())
}

/** Lock ids are non-negative integers (0-based, as in the contract). */
export function parseLockId(input: unknown): number {
  const s = String(input ?? '').trim()
  if (!/^\d{1,15}$/.test(s)) throw new ApiError(400, 'INVALID_ID', 'id must be a non-negative integer')
  const n = Number(s)
  if (!Number.isSafeInteger(n)) throw new ApiError(400, 'INVALID_ID', 'id is out of range')
  return n
}

function parseIntParam(v: string | null, name: string, def: number, min: number, max: number): number {
  if (v === null || v === '') return def
  if (!/^\d{1,9}$/.test(v.trim())) throw new ApiError(400, 'INVALID_PARAMETER', `${name} must be an integer between ${min} and ${max}`)
  const n = Number(v.trim())
  if (n < min || n > max) throw new ApiError(400, 'INVALID_PARAMETER', `${name} must be an integer between ${min} and ${max}`)
  return n
}

export type StatusFilter = ApiStatus | 'ACTIVE'

export interface ListQuery {
  status: StatusFilter | null
  token: `0x${string}` | null
  owner: `0x${string}` | null
  page: number
  limit: number
}

export function parseListQuery(params: URLSearchParams): ListQuery {
  const rawStatus = params.get('status')
  let status: StatusFilter | null = null
  if (rawStatus !== null && rawStatus !== '') {
    const up = rawStatus.trim().toUpperCase()
    if (up !== 'ACTIVE' && !API_STATUSES.includes(up as ApiStatus))
      throw new ApiError(400, 'INVALID_PARAMETER', 'status must be one of: locked, claimable, unlocked, burned, active')
    status = up as StatusFilter
  }
  const token = params.get('token')
  const owner = params.get('owner')
  return {
    status,
    token: token ? parseAddress(token, 'token') : null,
    owner: owner ? parseAddress(owner, 'owner') : null,
    page: parseIntParam(params.get('page'), 'page', 1, 1, 1_000_000),
    limit: parseIntParam(params.get('limit'), 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT),
  }
}

// ---------- formatting ----------

/** Same rules as getLockStatus() in the contract, evaluated at `now` (unix seconds). */
export function lockStatus(l: Pick<RawLock, 'burned' | 'withdrawn' | 'unlockTime'>, now: number): ApiStatus {
  if (l.burned) return 'BURNED'
  if (l.withdrawn) return 'UNLOCKED'
  if (now >= l.unlockTime) return 'CLAIMABLE'
  return 'LOCKED'
}

export const isSettled = (l: Pick<RawLock, 'burned' | 'withdrawn'>) => l.burned || l.withdrawn

export function matchesStatus(s: ApiStatus, f: StatusFilter | null): boolean {
  if (!f) return true
  if (f === 'ACTIVE') return s === 'LOCKED' || s === 'CLAIMABLE'
  return s === f
}

/** Exact decimal string, no separators, no float rounding: 1234500000000000000000 / 18 -> "1234.5". */
export function formatTokenAmount(raw: string | bigint, decimals: number | null): string | null {
  if (decimals === null || !Number.isInteger(decimals) || decimals < 0 || decimals > 77) return null
  return formatUnits(BigInt(raw), decimals)
}

/** part/total as a percent string with up to 4 decimals ("2.78", "0.0001", "100"); null when the supply is unknown or 0. */
export function percentOf(part: string | bigint, total: string | bigint | null): string | null {
  if (total === null) return null
  const t = BigInt(total)
  if (t <= 0n) return null
  const scaled = (BigInt(part) * 1_000_000n) / t // percent * 10^4
  const int = scaled / 10_000n
  const frac = (scaled % 10_000n).toString().padStart(4, '0').replace(/0+$/, '')
  return frac ? `${int}.${frac}` : int.toString()
}

export function timeField(unix: number | null) {
  if (unix === null || !Number.isFinite(unix)) return null
  // Dates past year 275760 are not representable; the contract caps locks at 100 years so this is only a guard.
  const d = new Date(unix * 1000)
  return { unix, iso: Number.isNaN(d.getTime()) ? null : d.toISOString() }
}

export const cleanApiName = (s: string | null) => (s === null ? null : cleanText(s, 64) || null)
export const cleanApiSymbol = (s: string | null) => (s === null ? null : cleanText(s, 32) || null)
/** Labels are at most 256 bytes on-chain; control and bidi-override characters are removed. */
export const cleanApiLabel = (s: string) => cleanText(s, 256)

export function tokenRef(t: RawToken, origin: string) {
  const address = getAddress(t.address)
  return {
    address,
    name: cleanApiName(t.name),
    symbol: cleanApiSymbol(t.symbol),
    decimals: t.decimals,
    logo: `${origin}/api/token-logo/${address}`,
  }
}

export function formatLock(l: RawLock, t: RawToken | undefined, origin: string, now: number) {
  const token: RawToken = t ?? { address: l.token, name: null, symbol: null, decimals: null, totalSupply: null }
  return {
    id: l.id,
    chainId: ELYSIUM_CHAIN_ID,
    token: tokenRef(token, origin),
    owner: getAddress(l.owner),
    amount: l.amount,
    amountFormatted: formatTokenAmount(l.amount, token.decimals),
    percentOfSupply: percentOf(l.amount, token.totalSupply),
    lockedAt: timeField(l.lockedAt),
    unlockTime: timeField(l.unlockTime),
    status: lockStatus(l, now),
    label: cleanApiLabel(l.label),
    proofUrl: `${origin}/proof/${l.id}`,
    ogImage: `${origin}/api/og/${l.id}.png`,
    explorerUrl: l.createdTx ? explorerTx(l.createdTx) : explorerAddress(ELYLOCK_CONTRACT_ADDRESS),
  }
}

export type ApiLock = ReturnType<typeof formatLock>

export function paginate<T>(items: T[], page: number, limit: number) {
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const start = (page - 1) * limit
  return {
    data: items.slice(start, start + limit),
    pagination: { page, limit, total, totalPages, hasMore: start + limit < total },
  }
}

/** Newest first (highest id first). */
export const newestFirst = (a: RawLock, b: RawLock) => b.id - a.id

export function errorBody(code: string, message: string) {
  return { error: { code, message } }
}
