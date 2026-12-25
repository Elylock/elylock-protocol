import { useCallback, useState } from 'react'
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, erc20Abi, isAddressEqual, parseEventLogs, type Hash } from 'viem'
import { useAccount, useConfig, useWriteContract } from 'wagmi'
import { getAccount, readContract, waitForTransactionReceipt } from 'wagmi/actions'
import { elysium } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS } from '../contract/config'

export type TxPhase = 'idle' | 'wallet' | 'pending' | 'done' | 'error'

/** Turns wallet / revert errors into one readable line. */
export function readableError(e: unknown): string {
  if (e instanceof BaseError) {
    const msg = e.shortMessage || e.message
    if (/user rejected|denied/i.test(msg) || e.walk((x) => x instanceof UserRejectedRequestError)) return 'Transaction rejected in wallet.'
    // Decode known contract errors into plain language.
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null
    const name = revert?.data?.errorName ?? (/OwnableUnauthorizedAccount/.test(e.message) ? 'OwnableUnauthorizedAccount' : undefined)
    if (name === 'OwnableUnauthorizedAccount') return 'Only the contract owner can do this. Switch to the owner wallet.'
    if (name === 'ReentrancyGuardReentrantCall') return 'The token tried to call back into ElyLock. This token is not supported.'
    if (name === 'SafeERC20FailedOperation') return 'The token transfer failed. Check your balance and approval.'
    const revertReason = revert?.reason
    if (revertReason) return `Contract rejected the transaction: ${revertReason}`
    const reason = (e as BaseError & { details?: string }).details
    return reason && !msg.includes(reason) ? `${msg} (${reason})` : msg
  }
  if (e instanceof Error) return e.message
  return String(e)
}

/**
 * Write side of ElyLock: approve → lock (payable, fee in HYPE) → optional burn, plus unlock().
 * Each call waits for the receipt so the UI can step through the flow.
 */
export function useLock() {
  const config = useConfig()
  const { address } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const [phase, setPhase] = useState<TxPhase>('idle')
  const [txHash, setTxHash] = useState<Hash>()
  const [error, setError] = useState<string>()

  const run = useCallback(
    async <T,>(send: () => Promise<Hash>, after?: (r: Awaited<ReturnType<typeof waitForTransactionReceipt>>) => T) => {
      setError(undefined)
      setPhase('wallet')
      try {
        const hash = await send()
        setTxHash(hash)
        setPhase('pending')
        const receipt = await waitForTransactionReceipt(config, { hash, chainId: elysium.id })
        if (receipt.status !== 'success') throw new Error('Transaction reverted on-chain.')
        setPhase('done')
        return after ? after(receipt) : (undefined as T)
      } catch (e) {
        setError(readableError(e))
        setPhase('error')
        throw e
      }
    },
    [config],
  )

  const lockOwner = useCallback(() => {
    const current = getAccount(config).address
    if (!address || !current || !isAddressEqual(current, address))
      throw new Error('Wallet changed. Review the lock with the original wallet.')
    return address
  }, [config, address])

  const approve = useCallback(
    (token: `0x${string}`, amount: bigint) =>
      run(() =>
        writeContractAsync({
          account: lockOwner(),
          address: token,
          abi: erc20Abi,
          functionName: 'approve',
          args: [ELYLOCK_CONTRACT_ADDRESS, amount],
          chainId: elysium.id,
        }),
      ),
    [run, writeContractAsync, lockOwner],
  )

  /**
   * Reads lockFee() from the contract immediately before sending and uses exactly that as msg.value
   * (0 when the fee is 0). Never uses a cached or hard-coded fee.
   * Returns the new lockId parsed from the LockCreated event.
   */
  const lock = useCallback(
    (token: `0x${string}`, amount: bigint, unlockTime: bigint, label: string) =>
      run(
        async () => {
          const fee = await readContract(config, {
            address: ELYLOCK_CONTRACT_ADDRESS,
            abi: ELYLOCK_ABI,
            functionName: 'lockFee',
            chainId: elysium.id,
          })
          return writeContractAsync({
            account: lockOwner(),
            address: ELYLOCK_CONTRACT_ADDRESS,
            abi: ELYLOCK_ABI,
            functionName: 'lock',
            args: [token, amount, unlockTime, label],
            value: fee,
            chainId: elysium.id,
          })
        },
        (receipt) => {
          const events = parseEventLogs({ abi: ELYLOCK_ABI, eventName: 'LockCreated', logs: receipt.logs })
            .filter(e => isAddressEqual(e.address, ELYLOCK_CONTRACT_ADDRESS))
          const [ev] = events
          // Direct locks allow fee-on-transfer tokens. The contract records the amount it actually received.
          if (events.length !== 1 || !address || !isAddressEqual(ev.args.owner, address) || !isAddressEqual(ev.args.token, token)
            || ev.args.unlockTime !== unlockTime || ev.args.label !== label)
            throw new Error('Lock confirmed but no matching ElyLock event was found.')
          return { id: ev.args.lockId as bigint, hash: receipt.transactionHash }
        },
      ),
    [run, writeContractAsync, config, address, lockOwner],
  )

  /** extendLock(lockId, newUnlockTime): lock owner only, strictly later than the current unlockTime. */
  const extend = useCallback(
    (lockId: bigint, newUnlockTime: bigint) =>
      run(() =>
        writeContractAsync({
          address: ELYLOCK_CONTRACT_ADDRESS,
          abi: ELYLOCK_ABI,
          functionName: 'extendLock',
          args: [lockId, newUnlockTime],
          chainId: elysium.id,
        }),
      ),
    [run, writeContractAsync],
  )

  /** Returns the burn tx hash. */
  const burn = useCallback(
    (lockId: bigint) =>
      run(
        () =>
          writeContractAsync({
            address: ELYLOCK_CONTRACT_ADDRESS,
            abi: ELYLOCK_ABI,
            functionName: 'burn',
            args: [lockId],
            chainId: elysium.id,
          }),
        (receipt) => receipt.transactionHash,
      ),
    [run, writeContractAsync],
  )

  const unlock = useCallback(
    (lockId: bigint) =>
      run(() =>
        writeContractAsync({
          address: ELYLOCK_CONTRACT_ADDRESS,
          abi: ELYLOCK_ABI,
          functionName: 'unlock',
          args: [lockId],
          chainId: elysium.id,
        }),
      ),
    [run, writeContractAsync],
  )

  const reset = useCallback(() => {
    setPhase('idle')
    setError(undefined)
    setTxHash(undefined)
  }, [])

  return { approve, lock, extend, burn, unlock, phase, txHash, error, reset, busy: phase === 'wallet' || phase === 'pending' }
}
