import { useEffect, useMemo } from 'react'
import { erc20Abi } from 'viem'
import { useQuery } from '@tanstack/react-query'
import { useBlockNumber, usePublicClient, useReadContract, useReadContracts } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { getBlockTime, getLockLogs } from '../lib/chainLogs'
import { cleanName, cleanSymbol } from '../lib/sanitize'
import { unknownMeta, type LockRecord, type TokenMeta } from '../lib/explorerModel'
import type { LockData } from '../lib/status'

const elyLock = { address: ELYLOCK_CONTRACT_ADDRESS, abi: ELYLOCK_ABI, chainId: elysium.id } as const

/** Most recent locks indexed client-side. Beyond this the stats say so (see "How these stats are calculated"). */
export const MAX_INDEXED = 5000

export const toRecord = (id: bigint, l: LockData): LockRecord => ({
  id,
  owner: l.owner,
  token: l.token,
  amount: l.amount,
  unlockTime: Number(l.unlockTime),
  burned: l.burned,
  withdrawn: l.withdrawn,
  label: l.label,
})

const warmed = new Set<string>()
/**
 * Resolves logos as soon as a token shows up in the lock list (i.e. right after its LockCreated): asks our resolver once
 * per token per page load, at idle time, so the edge cache is already warm when anyone opens the certificate.
 * Misses are re-checked by the resolver every 24 h (Cache-Control), hits are kept for 7 days.
 */
function useLogoWarmup(tokens: readonly string[]) {
  useEffect(() => {
    const fresh = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => !warmed.has(t)).slice(0, 25)
    if (fresh.length === 0) return
    const run = () => fresh.forEach((t) => {
      warmed.add(t)
      fetch(`/api/token-logo/${t}`, { priority: 'low' } as RequestInit).catch(() => undefined)
    })
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(run)
    else window.setTimeout(run, 1500)
  }, [tokens])
}

/** lockCount() + getLock(i) for every lock (batched through Multicall3). Progressive: count first, then structs. */
export function useAllLocks() {
  const countQ = useReadContract({
    ...elyLock,
    functionName: 'lockCount',
    query: { enabled: isContractDeployed, refetchInterval: 30_000 },
  })
  const total = typeof countQ.data === 'bigint' ? countQ.data : undefined
  const first = total !== undefined && total > BigInt(MAX_INDEXED) ? total - BigInt(MAX_INDEXED) : 0n
  const ids = useMemo(() => {
    const out: bigint[] = []
    if (total !== undefined) for (let i = first; i < total; i++) out.push(i)
    return out
  }, [first, total])

  const locksQ = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...elyLock, functionName: 'getLock', args: [id] }) as const),
    query: { enabled: ids.length > 0, refetchInterval: 30_000, structuralSharing: true },
  })

  const records = useMemo<LockRecord[]>(
    () => (locksQ.data ? (locksQ.data as readonly LockData[]).map((l, i) => toRecord(ids[i], l)) : []),
    [locksQ.data, ids],
  )
  useLogoWarmup(useMemo(() => records.map((r) => r.token), [records]))
  return {
    records,
    total: total === undefined ? undefined : Number(total),
    truncated: total !== undefined && total > BigInt(MAX_INDEXED),
    isLoading: countQ.isLoading || (ids.length > 0 && locksQ.isLoading),
    isError: countQ.isError || locksQ.isError,
    updatedAt: Math.max(countQ.dataUpdatedAt ?? 0, locksQ.dataUpdatedAt ?? 0),
    refetch: () => {
      countQ.refetch()
      locksQ.refetch()
    },
  }
}

/** symbol / name / decimals / totalSupply for a set of tokens (sanitized). */
export function useTokenMetas(addresses: readonly `0x${string}`[]) {
  const unique = useMemo(() => Array.from(new Set(addresses.map((a) => a.toLowerCase()))) as `0x${string}`[], [addresses])
  const q = useReadContracts({
    allowFailure: true,
    contracts: unique.flatMap((t) => [
      { address: t, abi: erc20Abi, chainId: elysium.id, functionName: 'symbol' } as const,
      { address: t, abi: erc20Abi, chainId: elysium.id, functionName: 'name' } as const,
      { address: t, abi: erc20Abi, chainId: elysium.id, functionName: 'decimals' } as const,
      { address: t, abi: erc20Abi, chainId: elysium.id, functionName: 'totalSupply' } as const,
    ]),
    query: { enabled: unique.length > 0, staleTime: 60_000 },
  })
  const metas = useMemo(() => {
    const m = new Map<string, TokenMeta>()
    unique.forEach((t, i) => {
      const [s, n, d, ts] = [q.data?.[i * 4], q.data?.[i * 4 + 1], q.data?.[i * 4 + 2], q.data?.[i * 4 + 3]]
      const dec = d?.status === 'success' ? Number(d.result) : undefined
      m.set(t.toLowerCase(), {
        ...unknownMeta(t),
        symbol: s?.status === 'success' ? cleanSymbol(s.result) : 'TOKEN',
        name: n?.status === 'success' ? cleanName(n.result) : '',
        decimals: dec !== undefined && dec <= 77 ? dec : 0,
        decimalsKnown: dec !== undefined && dec <= 77,
        totalSupply: ts?.status === 'success' ? (ts.result as bigint) : undefined,
      })
    })
    return m
  }, [q.data, unique])
  return { metas, isLoading: q.isLoading && unique.length > 0 }
}

/** Issue times (block timestamps) for a *visible* set of lock ids: LockCreated logs, then cached block times. */
export function useIssuedTimes(ids: readonly bigint[]) {
  const client = usePublicClient({ chainId: elysium.id })
  const key = ids.map(String).join(',')
  return useQuery({
    queryKey: ['issuedTimes', ELYLOCK_CONTRACT_ADDRESS, key],
    enabled: isContractDeployed && ids.length > 0 && !!client,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async (): Promise<Map<string, number>> => {
      const c = client!
      const logs = await getLockLogs(c, 'LockCreated').catch(() => [])
      const wanted = new Set(ids.map(String))
      const blocks = new Map<string, bigint>()
      for (const l of logs) {
        const id = (l as unknown as { args?: { lockId?: bigint } }).args?.lockId
        if (id !== undefined && wanted.has(id.toString()) && l.blockNumber) blocks.set(id.toString(), l.blockNumber)
      }
      const out = new Map<string, number>()
      await Promise.all(
        [...blocks].map(async ([id, bn]) => {
          const t = await getBlockTime(c, bn)
          if (t) out.set(id, t)
        }),
      )
      return out
    },
  })
}

/** Latest block number (+ when it was fetched) for "Latest block #… · updated …". */
export function useLatestBlock() {
  const q = useBlockNumber({ chainId: elysium.id, query: { refetchInterval: 10_000 } })
  return { block: q.data, updatedAt: q.dataUpdatedAt, isLoading: q.isLoading }
}
