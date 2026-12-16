// Public API v1: endpoint logic. Each function returns { body, maxAge }; functions/api/v1/* only wires them up.
import { formatEther, getAddress } from 'viem'
import { ELYLOCK_CONTRACT_ADDRESS, ELYSIUM_CHAIN_ID, EXPLORER_URL, SITE_URL } from '../config/constants.ts'
import { getSnapshot, getTokenMeta, health, type Snapshot } from './chain.ts'
import {
  ApiError,
  formatLock,
  formatTokenAmount,
  isSettled,
  lockStatus,
  matchesStatus,
  newestFirst,
  paginate,
  parseAddress,
  parseListQuery,
  parseLockId,
  percentOf,
  tokenRef,
  type ApiStatus,
  type RawLock,
} from './format.ts'
import type { Result } from './http.ts'

export const API_VERSION = '1.0.0'
const LIST_TTL = 30
const TOKEN_TTL = 60
const SETTLED_TTL = 3600
const HEALTH_TTL = 10

interface Ctx {
  waitUntil?: (p: Promise<unknown>) => void
}

const now = () => Math.floor(Date.now() / 1000)
const ttl = (snap: Snapshot, t: number) => (snap.stale ? 5 : t)

function meta(snap: Snapshot) {
  return {
    chainId: ELYSIUM_CHAIN_ID,
    contract: ELYLOCK_CONTRACT_ADDRESS,
    blockNumber: snap.blockNumber,
    updatedAt: new Date(snap.fetchedAt * 1000).toISOString(),
    stale: Boolean(snap.stale),
  }
}

function sumAmount(locks: RawLock[]): bigint {
  return locks.reduce((a, l) => a + BigInt(l.amount), 0n)
}

function listLocks(snap: Snapshot, origin: string, params: URLSearchParams, forced: { owner?: string; token?: string } = {}) {
  const q = parseListQuery(params)
  const owner = (forced.owner ?? q.owner)?.toLowerCase()
  const token = (forced.token ?? q.token)?.toLowerCase()
  const t = now()
  const rows = snap.locks
    .filter((l) => (!owner || l.owner.toLowerCase() === owner) && (!token || l.token.toLowerCase() === token) && matchesStatus(lockStatus(l, t), q.status))
    .sort(newestFirst)
  const { data, pagination } = paginate(rows, q.page, q.limit)
  return { data: data.map((l) => formatLock(l, snap.tokens[l.token.toLowerCase()], origin, t)), pagination }
}

export async function statsHandler(ctx: Ctx): Promise<Result> {
  const snap = await getSnapshot(ctx)
  const t = now()
  const counts: Record<ApiStatus, number> = { LOCKED: 0, CLAIMABLE: 0, UNLOCKED: 0, BURNED: 0 }
  for (const l of snap.locks) counts[lockStatus(l, t)]++
  const tokens = new Set(snap.locks.map((l) => l.token.toLowerCase()))
  const activeTokens = new Set(snap.locks.filter((l) => !isSettled(l)).map((l) => l.token.toLowerCase()))
  const owners = new Set(snap.locks.map((l) => l.owner.toLowerCase()))
  return {
    body: {
      data: {
        totalLocks: snap.lockCount,
        activeLocks: counts.LOCKED + counts.CLAIMABLE,
        lockedLocks: counts.LOCKED,
        claimableLocks: counts.CLAIMABLE,
        unlockedLocks: counts.UNLOCKED,
        burnedLocks: counts.BURNED,
        uniqueTokens: tokens.size,
        tokensWithActiveLocks: activeTokens.size,
        uniqueOwners: owners.size,
        fee: { amount: snap.lockFee, amountFormatted: formatEther(BigInt(snap.lockFee)), symbol: 'HYPE', decimals: 18 },
        feeRecipient: getAddress(snap.feeRecipient),
        contract: ELYLOCK_CONTRACT_ADDRESS,
        chainId: ELYSIUM_CHAIN_ID,
        explorer: EXPLORER_URL,
        site: SITE_URL,
      },
      meta: meta(snap),
    },
    maxAge: ttl(snap, LIST_TTL),
  }
}

export async function locksHandler(ctx: Ctx, url: URL): Promise<Result> {
  parseListQuery(url.searchParams) // validate before touching the RPC
  const snap = await getSnapshot(ctx)
  return { body: { ...listLocks(snap, url.origin, url.searchParams), meta: meta(snap) }, maxAge: ttl(snap, LIST_TTL) }
}

export async function lockHandler(ctx: Ctx, url: URL, rawId: string): Promise<Result> {
  const id = parseLockId(rawId)
  const snap = await getSnapshot(ctx)
  const l = snap.locks[id]
  if (!l || id >= snap.lockCount) throw new ApiError(404, 'LOCK_NOT_FOUND', `Lock #${id} does not exist`)
  return {
    body: { data: formatLock(l, snap.tokens[l.token.toLowerCase()], url.origin, now()), meta: meta(snap) },
    maxAge: ttl(snap, isSettled(l) ? SETTLED_TTL : LIST_TTL),
  }
}

export async function tokenHandler(ctx: Ctx, url: URL, rawAddress: string): Promise<Result> {
  const address = parseAddress(rawAddress, 'address')
  parseListQuery(url.searchParams)
  const snap = await getSnapshot(ctx)
  const tok = await getTokenMeta(address, snap)
  const t = now()
  const all = snap.locks.filter((l) => l.token.toLowerCase() === address.toLowerCase())
  const active = all.filter((l) => !isSettled(l))
  const burned = all.filter((l) => l.burned)
  const activeAmt = sumAmount(active)
  const burnedAmt = sumAmount(burned)
  const counts: Record<ApiStatus, number> = { LOCKED: 0, CLAIMABLE: 0, UNLOCKED: 0, BURNED: 0 }
  for (const l of all) counts[lockStatus(l, t)]++
  const nextUnlock = active.filter((l) => l.unlockTime > t).sort((a, b) => a.unlockTime - b.unlockTime)[0]
  const list = listLocks(snap, url.origin, url.searchParams, { token: address })
  return {
    body: {
      data: {
        ...tokenRef(tok, url.origin),
        chainId: ELYSIUM_CHAIN_ID,
        totalSupply: tok.totalSupply,
        totalSupplyFormatted: tok.totalSupply === null ? null : formatTokenAmount(tok.totalSupply, tok.decimals),
        locked: { amount: activeAmt.toString(), amountFormatted: formatTokenAmount(activeAmt, tok.decimals), percentOfSupply: percentOf(activeAmt, tok.totalSupply) },
        burned: { amount: burnedAmt.toString(), amountFormatted: formatTokenAmount(burnedAmt, tok.decimals), percentOfSupply: percentOf(burnedAmt, tok.totalSupply) },
        lockCount: { total: all.length, active: counts.LOCKED + counts.CLAIMABLE, locked: counts.LOCKED, claimable: counts.CLAIMABLE, unlocked: counts.UNLOCKED, burned: counts.BURNED },
        nextUnlock: nextUnlock ? { lockId: nextUnlock.id, unix: nextUnlock.unlockTime, iso: new Date(nextUnlock.unlockTime * 1000).toISOString() } : null,
        tokenPageUrl: `${url.origin}/token/${address}`,
        explorerUrl: `${EXPLORER_URL}/address/${address}`,
        locks: list.data,
      },
      pagination: list.pagination,
      meta: meta(snap),
    },
    maxAge: ttl(snap, TOKEN_TTL),
  }
}

export async function ownerLocksHandler(ctx: Ctx, url: URL, rawAddress: string): Promise<Result> {
  const owner = parseAddress(rawAddress, 'address')
  parseListQuery(url.searchParams)
  const snap = await getSnapshot(ctx)
  return { body: { owner, ...listLocks(snap, url.origin, url.searchParams, { owner }), meta: meta(snap) }, maxAge: ttl(snap, LIST_TTL) }
}

export async function healthHandler(): Promise<Result & { status: number }> {
  const h = await health()
  const ok = h.rpcs.some((r) => r.ok)
  return {
    status: ok ? 200 : 503,
    body: {
      status: ok ? (h.rpcs.every((r) => r.ok) ? 'ok' : 'degraded') : 'down',
      chainId: ELYSIUM_CHAIN_ID,
      contract: ELYLOCK_CONTRACT_ADDRESS,
      latestBlock: h.latest,
      latestBlockTime: h.blockTime === null ? null : { unix: h.blockTime, iso: new Date(h.blockTime * 1000).toISOString() },
      rpcs: h.rpcs,
      apiVersion: API_VERSION,
      time: new Date().toISOString(),
    },
    maxAge: HEALTH_TTL,
  }
}
