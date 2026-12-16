import { useQuery } from '@tanstack/react-query'
import { BLOCKSCOUT_TOKEN_API_ENABLED, EXPLORER_URL } from '../config/constants'

export interface BlockscoutToken {
  /** Icon served from the explorer's own host only (never random third-party hosts). */
  iconUrl: string | null
  /** null when the API is unreachable or does not report it: callers hide the figure, never fake it. */
  holders: number | null
}

/** One cached client-side lookup per token (https://elysium.kinetiq.xyz/api/v2/tokens/<addr>), shared by logos and holder counts. */
export function useBlockscoutToken(address?: string) {
  return useQuery({
    queryKey: ['blockscoutToken', address?.toLowerCase()],
    enabled: !!address && BLOCKSCOUT_TOKEN_API_ENABLED,
    staleTime: 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<BlockscoutToken> => {
      const empty: BlockscoutToken = { iconUrl: null, holders: null }
      try {
        const r = await fetch(`${EXPLORER_URL}/api/v2/tokens/${address}`, { headers: { accept: 'application/json' } })
        if (!r.ok) return empty
        const j = (await r.json()) as { icon_url?: unknown; holders_count?: unknown; holders?: unknown }
        let iconUrl: string | null = null
        if (typeof j.icon_url === 'string') {
          const u = new URL(j.icon_url)
          if (u.protocol === 'https:' && u.hostname === new URL(EXPLORER_URL).hostname) iconUrl = u.toString()
        }
        const raw = j.holders_count ?? j.holders
        const holders = typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN
        return { iconUrl, holders: Number.isFinite(holders) && holders >= 0 ? holders : null }
      } catch {
        return empty
      }
    },
  })
}
