// Public API v1: on-chain reads for functions/api/v1. One "snapshot" of the whole locker
// (every lock + token metadata + LockCreated times) is built with a handful of batched RPC calls
// (Multicall3 + one eth_getLogs), cached 30 s in memory and in the Cache API, and every endpoint is
// derived from it. Status is recomputed at response time, so a cached snapshot never shows a stale status.
import { createPublicClient, erc20Abi, fallback, http, parseAbi, toEventSelector, type PublicClient } from 'viem'
import {
  ELYLOCK_CONTRACT_ADDRESS,
  ELYLOCK_DEPLOY_BLOCK,
  ELYSIUM_CHAIN_ID,
  ELYSIUM_RPC_URLS,
  SITE_URL,
} from '../config/constants.ts'
import { ApiError, type RawLock, type RawToken } from './format.ts'

export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const
const LOCK_ABI = parseAbi([
  'function lockCount() view returns (uint256)',
  'function lockFee() view returns (uint256)',
  'function feeRecipient() view returns (address)',
  'function getLock(uint256) view returns ((address owner, address token, uint256 amount, uint256 unlockTime, bool burned, bool withdrawn, string label))',
])
const LOCK_CREATED_TOPIC = toEventSelector('LockCreated(uint256,address,address,uint256,uint256,string)')

const SNAPSHOT_TTL = 30 // seconds, fresh
const STALE_TTL = 3600 // seconds, served only when every RPC is down
const CHUNK = 200 // getLock calls per multicall

export interface Snapshot {
  v: 1
  blockNumber: string
  fetchedAt: number
  lockCount: number
  lockFee: string
  feeRecipient: string
  locks: RawLock[]
  /** keyed by lowercase token address */
  tokens: Record<string, RawToken>
  stale?: boolean
}

let client: PublicClient | null = null
export function rpc(): PublicClient {
  client ??= createPublicClient({
    transport: fallback(
      ELYSIUM_RPC_URLS.map((u) => http(u, { timeout: 6000, retryCount: 0 })),
      { retryCount: 1 },
    ),
  }) as PublicClient
  return client
}

const mc = { multicallAddress: MULTICALL3 } as const

/** name/symbol/decimals/totalSupply for many tokens in one multicall; failed fields are null. */
export async function readTokens(addresses: string[]): Promise<Record<string, RawToken>> {
  const out: Record<string, RawToken> = {}
  if (!addresses.length) return out
  const fns = ['name', 'symbol', 'decimals', 'totalSupply'] as const
  const res = await rpc().multicall({
    ...mc,
    allowFailure: true,
    contracts: addresses.flatMap((a) => fns.map((functionName) => ({ address: a as `0x${string}`, abi: erc20Abi, functionName }))),
  })
  addresses.forEach((a, i) => {
    const r = res.slice(i * 4, i * 4 + 4)
    const val = (k: number) => (r[k]?.status === 'success' ? r[k].result : null)
    const dec = val(2)
    const decN = dec === null ? null : Number(dec)
    out[a.toLowerCase()] = {
      address: a,
      name: val(0) === null ? null : String(val(0)),
      symbol: val(1) === null ? null : String(val(1)),
      decimals: decN !== null && Number.isInteger(decN) && decN >= 0 && decN <= 77 ? decN : null,
      totalSupply: val(3) === null ? null : (val(3) as bigint).toString(),
    }
  })
  return out
}

interface RpcLog {
  topics: string[]
  blockNumber: string
  transactionHash: string
  blockTimestamp?: string
}

/** LockCreated logs from the deploy block; on an RPC range error the range is split in halves. */
async function lockCreatedLogs(from: bigint, to: bigint): Promise<RpcLog[]> {
  try {
    return (await rpc().request({
      method: 'eth_getLogs',
      params: [{ address: ELYLOCK_CONTRACT_ADDRESS, topics: [LOCK_CREATED_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }],
    } as never)) as RpcLog[]
  } catch (e) {
    if (to - from <= 20_000n) throw e
    const mid = from + (to - from) / 2n
    return [...(await lockCreatedLogs(from, mid)), ...(await lockCreatedLogs(mid + 1n, to))]
  }
}

/** lockId -> { time, tx }. Never throws: on failure the API serves lockedAt = null. */
async function createdInfo(toBlock: bigint): Promise<Map<number, { time: number | null; tx: string }>> {
  const map = new Map<number, { time: number | null; tx: string }>()
  try {
    const logs = await lockCreatedLogs(ELYLOCK_DEPLOY_BLOCK, toBlock)
    const missing = new Set<string>()
    for (const l of logs) {
      const id = Number(BigInt(l.topics[1]))
      const time = l.blockTimestamp ? Number(BigInt(l.blockTimestamp)) : null
      if (time === null) missing.add(l.blockNumber)
      map.set(id, { time, tx: l.transactionHash })
    }
    // RPCs that do not return blockTimestamp on logs: read the blocks (capped).
    if (missing.size) {
      const blocks = [...missing].slice(0, 100)
      const times = new Map<string, number>()
      await Promise.all(
        blocks.map(async (bn) => {
          const b = await rpc().getBlock({ blockNumber: BigInt(bn) }).catch(() => null)
          if (b) times.set(bn, Number(b.timestamp))
        }),
      )
      for (const l of logs) {
        const id = Number(BigInt(l.topics[1]))
        const e = map.get(id)
        if (e && e.time === null) e.time = times.get(l.blockNumber) ?? null
      }
    }
  } catch {
    /* logs unavailable */
  }
  return map
}

async function buildSnapshot(): Promise<Snapshot> {
  const c = rpc()
  const [blockNumber, head] = await Promise.all([
    c.getBlockNumber(),
    c.multicall({
      ...mc,
      allowFailure: false,
      contracts: [
        { address: ELYLOCK_CONTRACT_ADDRESS, abi: LOCK_ABI, functionName: 'lockCount' },
        { address: ELYLOCK_CONTRACT_ADDRESS, abi: LOCK_ABI, functionName: 'lockFee' },
        { address: ELYLOCK_CONTRACT_ADDRESS, abi: LOCK_ABI, functionName: 'feeRecipient' },
      ],
    }),
  ])
  const [count, fee, feeRecipient] = head as [bigint, bigint, string]
  const n = Number(count)
  const ids = Array.from({ length: n }, (_, i) => i)
  const chunks: number[][] = []
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK))

  const [lockChunks, created] = await Promise.all([
    Promise.all(
      chunks.map((ch) =>
        c.multicall({
          ...mc,
          allowFailure: false,
          blockNumber,
          contracts: ch.map((id) => ({ address: ELYLOCK_CONTRACT_ADDRESS, abi: LOCK_ABI, functionName: 'getLock' as const, args: [BigInt(id)] as const })),
        }),
      ),
    ),
    createdInfo(blockNumber),
  ])

  const locks: RawLock[] = lockChunks.flat().map((r, id) => {
    const l = r as { owner: string; token: string; amount: bigint; unlockTime: bigint; burned: boolean; withdrawn: boolean; label: string }
    const ev = created.get(id)
    return {
      id,
      owner: l.owner,
      token: l.token,
      amount: l.amount.toString(),
      unlockTime: Number(l.unlockTime),
      burned: l.burned,
      withdrawn: l.withdrawn,
      label: l.label,
      lockedAt: ev?.time ?? null,
      createdTx: ev?.tx ?? null,
    }
  })
  const uniq = [...new Map(locks.map((l) => [l.token.toLowerCase(), l.token])).values()]
  const tokens = await readTokens(uniq)
  return {
    v: 1,
    blockNumber: blockNumber.toString(),
    fetchedAt: Math.floor(Date.now() / 1000),
    lockCount: n,
    lockFee: fee.toString(),
    feeRecipient,
    locks,
    tokens,
  }
}

// ---------- caching ----------

interface WaitCtx {
  waitUntil?: (p: Promise<unknown>) => void
}
const edgeCache = (): Cache | undefined => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
const keyFor = (kind: string) => new Request(`${SITE_URL}/__api-cache/v1/${ELYSIUM_CHAIN_ID}/${ELYLOCK_CONTRACT_ADDRESS}/${kind}`)

let memSnap: { snap: Snapshot; expires: number } | null = null

function putEdge(ctx: WaitCtx, kind: string, body: unknown, ttl: number) {
  const cache = edgeCache()
  if (!cache) return
  const p = cache
    .put(keyFor(kind), new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } }))
    .catch(() => {})
  if (ctx.waitUntil) ctx.waitUntil(p)
}

/** Snapshot: memory (30 s) -> Cache API (30 s) -> RPC; if every RPC fails, the last good copy (≤1 h) marked stale. */
export async function getSnapshot(ctx: WaitCtx = {}): Promise<Snapshot> {
  const now = Date.now()
  if (memSnap && memSnap.expires > now) return memSnap.snap
  const cache = edgeCache()
  if (cache) {
    const hit = await cache.match(keyFor('snapshot')).catch(() => undefined)
    if (hit) {
      const snap = (await hit.json()) as Snapshot
      memSnap = { snap, expires: now + 5_000 }
      return snap
    }
  }
  // No promise is shared between requests on purpose: Workers do not allow one request to await another's I/O.
  try {
    const snap = await buildSnapshot()
    memSnap = { snap, expires: Date.now() + SNAPSHOT_TTL * 1000 }
    putEdge(ctx, 'snapshot', snap, SNAPSHOT_TTL)
    putEdge(ctx, 'snapshot-stale', snap, STALE_TTL)
    return snap
  } catch {
    const stale = memSnap?.snap ?? (cache ? await cache.match(keyFor('snapshot-stale')).then((r) => (r ? (r.json() as Promise<Snapshot>) : null)).catch(() => null) : null)
    if (stale) return { ...stale, stale: true }
    throw new ApiError(503, 'UPSTREAM_UNAVAILABLE', 'Elysium RPC is unreachable, try again shortly')
  }
}

/** Token metadata for an address with no locks (not in the snapshot). 404 when it is not an ERC-20. */
export async function getTokenMeta(address: string, snap: Snapshot): Promise<RawToken> {
  const hit = snap.tokens[address.toLowerCase()]
  if (hit) return hit
  let t: RawToken | undefined
  try {
    t = (await readTokens([address]))[address.toLowerCase()]
  } catch {
    throw new ApiError(503, 'UPSTREAM_UNAVAILABLE', 'Elysium RPC is unreachable, try again shortly')
  }
  if (!t || (t.symbol === null && t.decimals === null && t.totalSupply === null))
    throw new ApiError(404, 'TOKEN_NOT_FOUND', 'No ERC-20 token at this address on Elysium')
  return t
}

// ---------- health ----------

async function probe(url: string) {
  const t0 = Date.now()
  try {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 5000)
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] },
        { jsonrpc: '2.0', id: 2, method: 'eth_blockNumber', params: [] },
      ]),
      signal: ctl.signal,
    })
    clearTimeout(timer)
    const j = (await r.json()) as { id: number; result?: string }[]
    const by = (id: number) => (Array.isArray(j) ? j.find((x) => x.id === id)?.result : undefined)
    const chain = by(1)
    const block = by(2)
    const ok = r.ok && chain !== undefined && Number(BigInt(chain)) === ELYSIUM_CHAIN_ID && block !== undefined
    return { url, ok, latencyMs: Date.now() - t0, blockNumber: block ? BigInt(block).toString() : null }
  } catch {
    return { url, ok: false, latencyMs: Date.now() - t0, blockNumber: null }
  }
}

export async function health() {
  const rpcs = await Promise.all(ELYSIUM_RPC_URLS.map(probe))
  const best = rpcs.filter((r) => r.ok).map((r) => BigInt(r.blockNumber!))
  const latest = best.length ? best.reduce((a, b) => (b > a ? b : a)).toString() : null
  let blockTime: number | null = null
  if (latest) {
    const b = await rpc().getBlock({ blockNumber: BigInt(latest) }).catch(() => null)
    blockTime = b ? Number(b.timestamp) : null
  }
  return { latest, blockTime, rpcs }
}
