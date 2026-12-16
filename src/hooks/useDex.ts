import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { loadDex, type DexInfo } from '../lib/dex'

const opts = (address: string) => ({
  queryKey: ['dex', address.toLowerCase()],
  queryFn: () => loadDex(address),
  staleTime: 60_000, // cache 60s
  gcTime: 5 * 60_000,
  retry: false,
})

/** DexScreener price / market cap / chart / logo for one token (batched with every other concurrent request). */
export function useDexToken(address?: string) {
  return useQuery({ ...opts(address ?? ''), enabled: !!address })
}

/** Same for a list; results share the per-token cache with useDexToken. */
export function useDexMap(addresses: readonly string[]) {
  const key = addresses.map((a) => a.toLowerCase()).join(',')
  const results = useQueries({ queries: addresses.map((a) => opts(a)) })
  const settled = results.every((r) => !r.isLoading)
  const map = useMemo(() => {
    const m = new Map<string, DexInfo>()
    addresses.forEach((a, i) => {
      const d = results[i]?.data
      if (d) m.set(a.toLowerCase(), d)
    })
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, results.map((r) => r.dataUpdatedAt).join(',')])
  return { map, isLoading: !settled }
}
