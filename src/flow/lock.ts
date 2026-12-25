import {
  decodeFunctionData, encodeAbiParameters, encodeFunctionData, erc20Abi, isAddressEqual, isHash,
  keccak256, parseAbiParameters, parseEventLogs, type Address, type Hash, type Log,
} from 'viem'
import type { AcceptedActionStatus, BuildActionCallsContext } from '@spicenet-io/spiceflow-ui'
import { ELYLOCK_CONTRACT_ADDRESS as locker, ELYSIUM_CHAIN_ID as chainId } from '../config/constants.ts'
import { elyLockAbi as abi } from '../contract/abi.ts'

export type LockOrder = {
  owner: Address
  token: Address
  amount: bigint
  unlockTime: bigint
  label: string
  fee: bigint
}

export function recoveryKey(o: LockOrder) {
  return 'elylock-' + keccak256(encodeAbiParameters(
    parseAbiParameters('uint256,address,address,address,uint256,uint256,string,uint256'),
    [BigInt(chainId), locker, o.owner, o.token, o.amount, o.unlockTime, o.label, o.fee],
  ))
}

// A cancelled remainder can follow a paid source step. Only discard untouched attempts.
export async function previousLock(actions: AcceptedActionStatus[], key: string, recovery: (id: string) => Promise<string>) {
  for (const action of actions) {
    const execution = action.externalExecution
    if (!execution || execution.recoveryKey !== key) continue
    const steps = action.intents[0]?.steps
    if (!['error', 'cancelled'].includes(action.status) || action.intents.length !== 1 || !steps?.length
      || steps.some(s => s.transactionHash !== null || !['created', 'error'].includes(s.status))
      || execution.status !== 'awaiting-wallet' || execution.calls.length !== 2
      || execution.calls.some(c => c.status !== 'unsubmitted' || c.transactionHash !== null || c.nonce !== null)
      || await recovery(action.actionId) !== 'cancelled') return action
  }
  return null
}

function calls(o: LockOrder) {
  return [
    { to: o.token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [locker, o.amount] }) },
    { to: locker, value: o.fee, data: encodeFunctionData({ abi, functionName: 'lock', args: [o.token, o.amount, o.unlockTime, o.label] }) },
  ]
}

export function lockCalls(o: LockOrder, amount: bigint, ctx: BuildActionCallsContext) {
  if (amount <= 0n || amount !== o.amount || ctx.chainId !== chainId || !isAddressEqual(ctx.destinationToken, o.token)
    || !ctx.executorAddress || !isAddressEqual(ctx.executorAddress, o.owner)
    || !ctx.beneficiary || !isAddressEqual(ctx.beneficiary, o.owner))
    throw new Error('The route does not deliver this lock amount to your connected wallet.')
  return calls(o)
}

// Reconstruct the review from the original backend action, never from editable form fields.
export function originalOrder(execution: NonNullable<AcceptedActionStatus['externalExecution']>, owner: Address): LockOrder {
  const invalid = new Error('The original wallet calls do not match this lock. Check your wallet activity.')
  if (execution.chainId !== chainId || execution.executor.toLowerCase() !== owner.toLowerCase()
    || execution.calls.length !== 2) throw invalid
  const last = execution.calls[1]
  const decoded = decodeFunctionData({ abi, data: last.data as Hash })
  if (decoded.functionName !== 'lock') throw invalid
  const [token, amount, unlockTime, label] = decoded.args
  const order = { owner, token, amount, unlockTime, label, fee: BigInt(last.value) }
  if (amount <= 0n || execution.inputAmount !== amount.toString() || token.toLowerCase() !== execution.inputToken.toLowerCase()
    || execution.recoveryKey !== recoveryKey(order) || !calls(order).every((expected, i) => {
      const actual = execution.calls[i]
      return expected.to.toLowerCase() === actual.to.toLowerCase() && actual.data.toLowerCase() === expected.data
        && BigInt(actual.value) === expected.value
    })) throw invalid
  return order
}

type Receipt = { status: string; transactionHash: Hash; logs: Log[] }

// The SDK checks this for fresh delivery. Resuming skips the quote and requires a fresh receipt check.
export function verifyDelivery(o: LockOrder, sender: Address, hash: Hash, receipt: Receipt, balance: bigint) {
  const total = parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: receipt.logs })
    .filter(e => isAddressEqual(e.address, o.token) && isAddressEqual(e.args.from, sender) && isAddressEqual(e.args.to, o.owner))
    .reduce((sum, e) => sum + e.args.value, 0n)
  if (receipt.status !== 'success' || receipt.transactionHash !== hash || total !== o.amount || balance < o.amount)
    throw new Error('Check the original delivery and your Elysium balance before continuing.')
}

export function lockId(o: LockOrder, hash: Hash, receipt: Receipt & { from: Address; to: Address | null }) {
  const events = parseEventLogs({ abi, eventName: 'LockCreated', logs: receipt.logs })
    .filter(event => isAddressEqual(event.address, locker))
  const event = events[0]?.args
  if (!isHash(hash) || receipt.status !== 'success' || receipt.transactionHash !== hash || !receipt.to
    || !isAddressEqual(receipt.to, locker) || !isAddressEqual(receipt.from, o.owner) || events.length !== 1
    || !isAddressEqual(event.owner, o.owner) || !isAddressEqual(event.token, o.token)
    || event.amount !== o.amount || event.unlockTime !== o.unlockTime || event.label !== o.label)
    throw new Error('Could not verify this lock. Check the original transaction before continuing.')
  return event.lockId
}
