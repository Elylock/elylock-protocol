import { useAccount, useReadContracts } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'

const elyLock = { address: ELYLOCK_CONTRACT_ADDRESS, abi: ELYLOCK_ABI, chainId: elysium.id } as const

/** Live owner(), feeRecipient(), lockFee(), MAX_FEE() + whether the connected wallet is the owner. */
export function useContractConfig() {
  const { address } = useAccount()
  const q = useReadContracts({
    allowFailure: true,
    contracts: [
      { ...elyLock, functionName: 'owner' },
      { ...elyLock, functionName: 'feeRecipient' },
      { ...elyLock, functionName: 'lockFee' },
      { ...elyLock, functionName: 'MAX_FEE' },
    ],
    query: { enabled: isContractDeployed, refetchInterval: 30_000 },
  })
  const [o, r, f, m] = q.data ?? []
  const owner = o?.status === 'success' ? (o.result as `0x${string}`) : undefined
  return {
    owner,
    feeRecipient: r?.status === 'success' ? (r.result as `0x${string}`) : undefined,
    lockFee: f?.status === 'success' ? (f.result as bigint) : undefined,
    maxFee: m?.status === 'success' ? (m.result as bigint) : undefined,
    /** UI convenience only: the contract itself enforces onlyOwner. */
    isOwner: !!address && !!owner && address.toLowerCase() === owner.toLowerCase(),
    isLoading: q.isLoading,
    isError: q.isError,
    refetch: q.refetch,
  }
}
