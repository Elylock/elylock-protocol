import { isAddress, erc20Abi } from 'viem'
import { useAccount, useReadContracts } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, ZERO_ADDRESS, isContractDeployed } from '../contract/config'
import { cleanName, cleanSymbol } from '../lib/sanitize'

export interface TokenInfo {
  name: string
  symbol: string
  decimals: number
  balance?: bigint
  allowance?: bigint
  totalSupply?: bigint
}

/** Reads name/symbol/decimals (+ balance & allowance for the connected wallet) of an ERC20. */
export function useTokenInfo(token?: string) {
  const { address } = useAccount()
  const valid = !!token && isAddress(token)
  const t = (valid ? token : undefined) as `0x${string}` | undefined
  const base = { address: t, abi: erc20Abi, chainId: elysium.id } as const
  const who = address ?? ZERO_ADDRESS

  const q = useReadContracts({
    allowFailure: true,
    contracts: [
      { ...base, functionName: 'name' },
      { ...base, functionName: 'symbol' },
      { ...base, functionName: 'decimals' },
      { ...base, functionName: 'balanceOf', args: [who] },
      { ...base, functionName: 'allowance', args: [who, ELYLOCK_CONTRACT_ADDRESS] },
      { ...base, functionName: 'totalSupply' },
    ],
    query: { enabled: valid, refetchInterval: 15_000 },
  })

  const [name, symbol, decimals, balance, allowance, supply] = q.data ?? []
  const ok = symbol?.status === 'success' && decimals?.status === 'success'
  const info: TokenInfo | undefined = ok
    ? {
        name: cleanName(name?.status === 'success' ? name.result : symbol.result) || cleanSymbol(symbol.result),
        symbol: cleanSymbol(symbol.result),
        decimals: Number(decimals.result),
        balance: address && balance?.status === 'success' ? (balance.result as bigint) : undefined,
        allowance:
          address && isContractDeployed && allowance?.status === 'success' ? (allowance.result as bigint) : undefined,
        totalSupply: supply?.status === 'success' ? (supply.result as bigint) : undefined,
      }
    : undefined

  return {
    info,
    isValidAddress: valid,
    isLoading: q.isLoading,
    notAToken: valid && !q.isLoading && !ok,
    refetch: q.refetch,
  }
}
