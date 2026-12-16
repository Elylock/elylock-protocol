// Log + block-time helpers: chunked eth_getLogs from the deploy block, cached, never throwing.
import type { Abi, AbiEvent, Address, PublicClient } from 'viem'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS, ELYLOCK_DEPLOY_BLOCK } from '../contract/config'

const CHUNK = 500_000n // blocks per eth_getLogs request (the RPC accepts far more; this keeps requests small)

/** Splits [from, to] into chunks; on a failed chunk retries it as halves (down to 5k blocks). */
async function logsRange<T>(fetch: (from: bigint, to: bigint) => Promise<T[]>, from: bigint, to: bigint): Promise<T[]> {
  try {
    return await fetch(from, to)
  } catch (e) {
    if (to - from <= 5_000n) throw e
    const mid = from + (to - from) / 2n
    return [...(await logsRange(fetch, from, mid)), ...(await logsRange(fetch, mid + 1n, to))]
  }
}

export async function getLockLogs(
  client: PublicClient,
  eventName: 'LockCreated' | 'Withdrawn' | 'Burned' | 'LockExtended',
  args?: { lockId?: bigint; owner?: Address; token?: Address },
  toBlock?: bigint,
) {
  const latest = toBlock ?? (await client.getBlockNumber())
  const out: Awaited<ReturnType<typeof client.getContractEvents>> = []
  for (let from = ELYLOCK_DEPLOY_BLOCK; from <= latest; from += CHUNK) {
    const to = from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n
    const part = await logsRange(
      (f, t) =>
        client.getContractEvents({
          address: ELYLOCK_CONTRACT_ADDRESS,
          abi: ELYLOCK_ABI as Abi,
          eventName,
          args: args as never,
          fromBlock: f,
          toBlock: t,
        }),
      from,
      to,
    )
    out.push(...part)
  }
  return out
}

// Block timestamps never change: cache them forever (memory + localStorage, both guarded).
const mem = new Map<string, number>()
const LS_PREFIX = 'ely:blk:'
export async function getBlockTime(client: PublicClient, blockNumber: bigint): Promise<number | undefined> {
  const key = blockNumber.toString()
  const hit = mem.get(key)
  if (hit) return hit
  try {
    const ls = window.localStorage.getItem(LS_PREFIX + key)
    if (ls) {
      mem.set(key, Number(ls))
      return Number(ls)
    }
  } catch {
    /* storage unavailable */
  }
  try {
    const b = await client.getBlock({ blockNumber })
    const t = Number(b.timestamp)
    mem.set(key, t)
    try {
      window.localStorage.setItem(LS_PREFIX + key, String(t))
    } catch {
      /* ignore */
    }
    return t
  } catch {
    return undefined
  }
}

export type LockEventMap = { createdAt?: number; createdBlock?: bigint; createdTx?: `0x${string}`; burnedAt?: number; burnedTx?: `0x${string}`; withdrawnAt?: number }

export type { AbiEvent }
