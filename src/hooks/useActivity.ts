import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { getBlockTime, getLockLogs } from '../lib/chainLogs'
import type { ActivityEvent } from '../lib/landingModel'

/** Every LockCreated and Burned log since the deploy block, with block timestamps (cached forever per block). */
export function useActivity() {
  const client = usePublicClient({ chainId: elysium.id })
  return useQuery({
    queryKey: ['activity', ELYLOCK_CONTRACT_ADDRESS],
    enabled: isContractDeployed && !!client,
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<ActivityEvent[]> => {
      const c = client!
      const latest = await c.getBlockNumber()
      const [created, burned] = await Promise.all([getLockLogs(c, 'LockCreated', undefined, latest), getLockLogs(c, 'Burned', undefined, latest)])
      const tagged = [
        ...created.map((l) => ({ bn: l.blockNumber, kind: 'lock' as const })),
        ...burned.map((l) => ({ bn: l.blockNumber, kind: 'burn' as const })),
      ].filter((x): x is { bn: bigint; kind: 'lock' | 'burn' } => x.bn != null)
      const blocks = [...new Set(tagged.map((x) => x.bn.toString()))]
      const times = new Map<string, number>()
      for (let i = 0; i < blocks.length; i += 8) {
        await Promise.all(
          blocks.slice(i, i + 8).map(async (b) => {
            const t = await getBlockTime(c, BigInt(b))
            if (t) times.set(b, t)
          }),
        )
      }
      const out: ActivityEvent[] = []
      for (const x of tagged) {
        const t = times.get(x.bn.toString())
        if (t) out.push({ t, kind: x.kind })
      }
      return out
    },
  })
}
