import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { getBlockTime, getLockLogs, type LockEventMap } from '../lib/chainLogs'

/** Issued / burned / withdrawn times for ONE lock, from LockCreated / Burned / Withdrawn logs. Never throws. */
export function useLockEvents(lockId?: bigint, enabled = true, fastPoll = false) {
  const client = usePublicClient({ chainId: elysium.id })
  return useQuery({
    queryKey: ['lockEvents', ELYLOCK_CONTRACT_ADDRESS, lockId?.toString()],
    enabled: enabled && isContractDeployed && lockId !== undefined && !!client,
    staleTime: fastPoll ? 0 : 60_000,
    // right after creation the RPC may not serve the logs yet: poll until the creation event shows up
    refetchInterval: (q) => (fastPoll && !q.state.data?.createdTx ? 2500 : false),
    retry: 1,
    queryFn: async (): Promise<LockEventMap> => {
      const c = client!
      const latest = await c.getBlockNumber()
      const [created, burned, withdrawn] = await Promise.all([
        getLockLogs(c, 'LockCreated', { lockId }, latest).catch(() => []),
        getLockLogs(c, 'Burned', { lockId }, latest).catch(() => []),
        getLockLogs(c, 'Withdrawn', { lockId }, latest).catch(() => []),
      ])
      const out: LockEventMap = {}
      const cr = created[0]
      if (cr) {
        out.createdBlock = cr.blockNumber ?? undefined
        out.createdTx = cr.transactionHash ?? undefined
        if (cr.blockNumber) out.createdAt = await getBlockTime(c, cr.blockNumber)
      }
      const bu = burned[0]
      if (bu) {
        out.burnedTx = bu.transactionHash ?? undefined
        if (bu.blockNumber) out.burnedAt = await getBlockTime(c, bu.blockNumber)
      }
      const wd = withdrawn[0]
      if (wd?.blockNumber) out.withdrawnAt = await getBlockTime(c, wd.blockNumber)
      return out
    },
  })
}
