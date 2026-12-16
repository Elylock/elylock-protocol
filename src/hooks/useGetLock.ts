import { erc20Abi } from 'viem'
import { useQuery } from '@tanstack/react-query'
import { usePublicClient, useReadContracts } from 'wagmi'
import { elysium } from '../config/chain'
import {
  ELYLOCK_ABI,
  ELYLOCK_CONTRACT_ADDRESS,
  ELYLOCK_DEPLOY_BLOCK,
  isContractDeployed,
} from '../contract/config'
import type { LockData, LockStatus } from '../lib/status'
import { cleanName, cleanSymbol } from '../lib/sanitize'

const elyLock = { address: ELYLOCK_CONTRACT_ADDRESS, abi: ELYLOCK_ABI, chainId: elysium.id } as const

/** getLock(lockId) + getLockStatus(lockId) + the locked token's metadata. Public: no wallet needed. */
export function useGetLock(lockId?: bigint, fastPoll = false) {
  const enabled = isContractDeployed && lockId !== undefined
  const id = lockId ?? 0n

  const lockQ = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...elyLock, functionName: 'getLock', args: [id] },
      { ...elyLock, functionName: 'getLockStatus', args: [id] },
      { ...elyLock, functionName: 'lockCount' },
    ],
    query: {
      enabled,
      // fresh from Create: poll every 2.5s until the lock is visible (the RPC may lag a block), then every 30s
      refetchInterval: (q) => {
        if (!fastPoll) return 30_000
        const d = q.state.data as readonly unknown[] | undefined
        const visible = !!d && d[0] !== undefined && lockId !== undefined && typeof d[2] === 'bigint' && lockId < (d[2] as bigint)
        return visible ? 30_000 : 2500
      },
    },
  })

  const lock = lockQ.data?.[0] as LockData | undefined
  const chainStatus = lockQ.data?.[1] as LockStatus | undefined
  const lockCount = lockQ.data?.[2] as bigint | undefined
  const exists = !!lock && lockId !== undefined && lockCount !== undefined && lockId < lockCount
  const token = exists ? lock!.token : undefined

  const tokenQ = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: token, abi: erc20Abi, chainId: elysium.id, functionName: 'symbol' },
      { address: token, abi: erc20Abi, chainId: elysium.id, functionName: 'decimals' },
      { address: token, abi: erc20Abi, chainId: elysium.id, functionName: 'name' },
      { address: token, abi: erc20Abi, chainId: elysium.id, functionName: 'totalSupply' },
    ],
    query: { enabled: exists },
  })
  const [sym, dec, nm, ts] = tokenQ.data ?? []

  return {
    lock: exists ? lock : undefined,
    chainStatus,
    notFound: enabled && lockQ.isSuccess && !exists,
    /** Only the lock itself: the proof card renders as soon as this resolves. */
    isLoading: lockQ.isLoading,
    /** Token metadata still loading: show inline skeletons for amount/symbol. */
    tokenLoading: exists && tokenQ.isLoading,
    isError: lockQ.isError,
    error: lockQ.error,
    refetch: () => {
      lockQ.refetch()
      tokenQ.refetch()
    },
    symbol: sym?.status === 'success' ? cleanSymbol(sym.result) : 'TOKEN',
    tokenName: nm?.status === 'success' ? cleanName(nm.result) || undefined : undefined,
    /** False if decimals() failed: amounts must then be shown as raw units, never guessed. */
    decimalsKnown: dec?.status === 'success' && Number(dec.result) <= 77,
    decimals: dec?.status === 'success' && Number(dec.result) <= 77 ? Number(dec.result) : 0,
    totalSupply: ts?.status === 'success' ? (ts.result as bigint) : undefined,
  }
}

/** Finds the LockCreated tx (hash + block timestamp) for the explorer link and the progress bar. */
export function useLockCreation(lockId?: bigint) {
  const client = usePublicClient({ chainId: elysium.id })
  return useQuery({
    queryKey: ['lockCreation', ELYLOCK_CONTRACT_ADDRESS, lockId?.toString()],
    enabled: isContractDeployed && lockId !== undefined && !!client,
    staleTime: Infinity,
    retry: 1,
    queryFn: async () => {
      const logs = await client!.getContractEvents({
        address: ELYLOCK_CONTRACT_ADDRESS,
        abi: ELYLOCK_ABI,
        eventName: 'LockCreated',
        args: { lockId: lockId! },
        fromBlock: ELYLOCK_DEPLOY_BLOCK,
        toBlock: 'latest',
      })
      const log = logs[0]
      if (!log) return null
      const block = await client!.getBlock({ blockNumber: log.blockNumber })
      return { txHash: log.transactionHash, createdAt: Number(block.timestamp) }
    },
  })
}

/** Global protocol stats: lockCount + lockFee. */
export function useProtocolStats() {
  const q = useReadContracts({
    allowFailure: true,
    contracts: [
      { ...elyLock, functionName: 'lockCount' },
      { ...elyLock, functionName: 'lockFee' },
    ],
    query: { enabled: isContractDeployed, refetchInterval: 30_000 },
  })
  const [count, fee] = q.data ?? []
  return {
    lockCount: count?.status === 'success' ? (count.result as bigint) : undefined,
    lockFee: fee?.status === 'success' ? (fee.result as bigint) : undefined,
    isLoading: q.isLoading,
    isError: q.isError,
  }
}
