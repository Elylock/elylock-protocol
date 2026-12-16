import { formatGwei } from 'viem'
import { useQuery } from '@tanstack/react-query'
import { useGasPrice } from 'wagmi'
import { elysium } from '../config/chain'

export type GasLevel = 'Low' | 'Normal' | 'High'

/**
 * Elysium's base fee sits at 0.5 gwei when idle, so: < 1 gwei = Low, < 3 gwei = Normal, otherwise High.
 * (Thresholds are ours; the number itself is the live eth_gasPrice.)
 */
export const gasLevel = (gwei: number): GasLevel => (gwei < 1 ? 'Low' : gwei < 3 ? 'Normal' : 'High')

export function useGas() {
  const q = useGasPrice({ chainId: elysium.id, query: { refetchInterval: 15_000 } })
  const gwei = q.data !== undefined ? Number(formatGwei(q.data)) : undefined
  return { gwei, level: gwei !== undefined ? gasLevel(gwei) : undefined, isLoading: q.isLoading, isError: q.isError }
}

/**
 * HYPE/USD from CoinGecko's free endpoint (id "hyperliquid"). Hidden by the caller when unreachable.
 * Elysium's native token is HYPE; the UI labels the source so nobody mistakes it for an on-chain oracle.
 */
export function useHypePrice() {
  return useQuery({
    queryKey: ['hypePrice'],
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: false,
    queryFn: async (): Promise<number | null> => {
      try {
        const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=hyperliquid&vs_currencies=usd')
        if (!r.ok) return null
        const j = (await r.json()) as { hyperliquid?: { usd?: unknown } }
        const v = j.hyperliquid?.usd
        return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
      } catch {
        return null
      }
    },
  })
}
