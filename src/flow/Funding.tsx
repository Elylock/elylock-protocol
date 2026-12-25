import { useCallback, useEffect, useRef, useState } from 'react'
import { PrivyProvider, getEmbeddedConnectedWallet, useCreateWallet, useLoginWithSiwe, usePrivy, useWallets } from '@privy-io/react-auth'
import { getChainMeta, getTokenByAddress, requireViemChain } from '@spicenet-io/spiceflow-core'
import { SpiceFlowProvider, assetPositionId, relayerService, useSpiceActionActivity, useSpiceSupply,
  type AcceptedActionStatus, type Asset, type BuildActionCallsContext } from '@spicenet-io/spiceflow-ui'
import { useQuery } from '@tanstack/react-query'
import { erc20Abi, formatEther, formatUnits, isAddress, isHash, type Address } from 'viem'
import { useAccount, usePublicClient, useSignMessage } from 'wagmi'
import { elysium, explorerTx } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS as locker } from '../contract/config'
import { formatUtc, nowSec, shortAddr } from '../lib/format'
import { lockCalls, lockId, originalOrder, previousLock, recoveryKey, verifyDelivery, type LockOrder } from './lock'

const api = 'https://tx-submission-api.spicenet.io'
const ids = [1, 42161, 8453, 56, 137, 143, 4114, 4663, elysium.id]
const chains = ids.map(id => id === elysium.id ? elysium : requireViemChain(id))
const rpc = Object.fromEntries(chains.map(chain => [chain.id, chain.rpcUrls.default.http[0]]))
// An exact-output ETH swap can leave unused WETH in the funding wallet.
const wrappedEth = [
  { chainId: 1, address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' },
  { chainId: 42161, address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1' },
  { chainId: 8453, address: '0x4200000000000000000000000000000000000006' },
].map(t => ({ ...t, address: t.address as Address, symbol: 'WETH', decimals: 18 }))
const network = (id: number) => id === 56 ? 'BNB Chain' : id === 4663 ? 'Robinhood Chain' : getChainMeta(id)?.displayName
const destination = getTokenByAddress('0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65', elysium.id)!
const usdc = { address: destination.address as Address, decimals: destination.decimals, symbol: destination.symbol, chainId: elysium.id }
const same = (a?: string | null, b?: string | null) => !!a && a.toLowerCase() === b?.toLowerCase()
const units = (n: bigint, asset: { symbol: string; decimals: number } = usdc) => formatUnits(n, asset.decimals) + ' ' + asset.symbol
relayerService.setBaseUrl(api)

type Props = {
  order?: LockOrder
  owner: Address
  onClose: () => void
  onBusy: (busy: boolean) => void
  onProof: (id: bigint, hash: string) => void
}

export default function Funding(props: Props) {
  // Elysium has no default destination swap venue. Only the mapped ERC20 can be delivered cross-chain.
  if (props.order && !same(props.order.token, usdc.address)) return (
    <div className="space-y-4">
      <p role="alert">No cross-chain route for this token on Elysium. You can still lock it from your Elysium balance.</p>
      <button className="btn-ghost w-full" onClick={props.onClose}>Back to lock</button>
    </div>
  )
  return (
    <PrivyProvider appId="cmltzt02300i20cl8zqgzgho8" config={{
      supportedChains: chains, loginMethods: ['wallet'], appearance: { theme: 'dark' },
      embeddedWallets: { ethereum: { createOnLogin: 'all-users' } },
    }}>
      <Account {...props} />
    </PrivyProvider>
  )
}

function Account(props: Props) {
  const { owner, order, onBusy, onClose } = props
  const { ready, authenticated, user, logout } = usePrivy()
  const { generateSiweMessage, loginWithSiwe } = useLoginWithSiwe()
  const { wallets, ready: loaded } = useWallets()
  const { createWallet } = useCreateWallet()
  const { connector, chainId } = useAccount()
  const { signMessageAsync } = useSignMessage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [extra, setExtra] = useState<{ chainId: number; address: Address }[]>([])
  const linked = user?.linkedAccounts.some(a => a.type === 'wallet' && a.chainType === 'ethereum'
    && a.connectorType !== 'embedded' && same(a.address, owner))
  const embedded = getEmbeddedConnectedWallet(wallets)
  const existing = user?.linkedAccounts.find(a => a.type === 'wallet' && a.chainType === 'ethereum' && a.connectorType === 'embedded')

  useEffect(() => () => onBusy(false), [onBusy])
  async function setup() {
    setBusy(true)
    onBusy(true)
    setError('')
    try {
      if (authenticated && !linked) await logout()
      else if (authenticated) await createWallet()
      else {
        if (!chainId || !connector || !same((await connector.getAccounts())[0], owner)) throw Error('Wallet changed')
        const message = await generateSiweMessage({ address: owner, chainId: `eip155:${chainId}` })
        const signature = await signMessageAsync({ account: owner, message })
        await loginWithSiwe({ message, signature, connectorType: connector.type })
      }
    } catch (e) {
      setError(/reject|denied|cancel/i.test(String(e)) ? 'Sign-in cancelled.' : 'Could not open your funding wallet. Check your connection and try again.')
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  if (!ready || (authenticated && !loaded)) return <p role="status">Checking your wallet…</p>
  if (authenticated && linked && existing?.type === 'wallet') {
    if (!embedded || !same(embedded.address, existing.address) || same(embedded.address, owner))
      return <p role="status">Opening your Spice Flow wallet…</p>
    return (
      <SpiceFlowProvider provider="privy" network="mainnet" mode="7702" apiUrl={api} appName="ElyLock"
        nativeChainId={elysium.id} supportedChainIds={ids} rpcOverrides={rpc} additionalSourceTokens={[...wrappedEth, ...extra]}>
        <Actions {...props} key={embedded.address} embedded={embedded.address as Address}
          addToken={(chainId, address) => setExtra([{ chainId, address }])} />
      </SpiceFlowProvider>
    )
  }

  return (
    <div className="space-y-4">
      <h3 className="text-xl font-semibold text-ink">{order ? 'Fund your lock' : 'Resume funding'}</h3>
      {order && <p>{units(order.amount)} on Elysium · {shortAddr(owner)}</p>}
      <Networks />
      <p>{authenticated && !linked ? 'Sign out of the previous Spice Flow account to use this wallet.' :
        'Sign in with your connected wallet to access your recoverable Spice Flow wallet through Privy. Your connected wallet will own the lock.'}</p>
      {error && <p role="alert" className="text-ember">{error}</p>}
      <button className="btn-primary w-full" disabled={busy} onClick={setup}>{busy ? 'Check your wallet…' :
        !authenticated ? 'Sign in with your wallet' : linked ? 'Create funding wallet' : 'Sign out of Spice Flow'}</button>
      <button className="w-full text-ink-3" onClick={onClose} disabled={busy}>Back to lock</button>
    </div>
  )
}

type Checkout = Props & { embedded: Address; addToken: (id: number, token: Address) => void }

const recoveryStatus = (id: string) => relayerService.getIntentRecoveryStatus(id, 0)

function Actions(props: Checkout) {
  const { embedded, owner, order, onClose } = props
  const activity = useSpiceActionActivity(embedded)
  const [selected, setSelected] = useState<string>()
  // Keep the controller mounted while its own action progresses, including after delivery.
  const matches = activity.actions.filter(a => a.externalExecution?.recoveryKey.startsWith('elylock-')
    && same(a.externalExecution.executor, owner) && same(a.user, embedded))
  const [started, setStarted] = useState(false)
  const key = order ? recoveryKey(order) : ''
  const earlier = matches.filter(a => a.externalExecution?.recoveryKey === key)
  const active = earlier.find(a => a.status !== 'error' && a.status !== 'cancelled')
  const checkCancellation = !started && !active && earlier.length > 0
  const history = useQuery({
    queryKey: ['elylock-history', embedded, key, earlier],
    queryFn: () => previousLock(earlier, key, recoveryStatus),
    enabled: checkCancellation, retry: 1,
  })
  const prior = selected ? matches.find(a => a.actionId === selected) : active ?? history.data
  if ((!started && !activity.updatedAt && activity.error) || (checkCancellation && history.isError))
    return <p role="alert">Could not check your previous funding. Please wait before paying.</p>
  if ((!started && !activity.updatedAt) || (checkCancellation && history.isPending))
    return <p role="status">Checking previous funding…</p>
  if (prior && !started) {
    try {
      const saved = originalOrder(prior.externalExecution!, owner)
      if (!same(saved.token, usdc.address)) throw Error('Unsupported token')
      return <Payment {...props} key={prior.actionId} order={saved} original={prior} />
    } catch {
      return <p role="alert">Could not verify the original lock details. Check wallet activity before continuing.</p>
    }
  }
  if (!order) return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold text-ink">Recent locks</h3>
      {!matches.length && <p>No recent Spice Flow locks for this wallet.</p>}
      {matches.map(a => <button key={a.actionId} className="btn-ghost w-full" onClick={() => setSelected(a.actionId)}>
        {new Date(a.createdAt).toLocaleString()} · {a.externalExecution?.status === 'complete' ? 'Check proof' : 'Check funding'}
      </button>)}
      <button className="w-full text-ink-3" onClick={onClose}>Back to lock</button>
    </div>
  )
  return <Payment {...props} order={order} cancelled={checkCancellation} onStart={() => setStarted(true)} />
}

function Networks({ chain, choose }: { chain?: number; choose?: (id: number) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 min-[450px]:grid-cols-3">
      {ids.map(id => <button key={id} disabled={!choose} aria-pressed={chain === id} onClick={() => choose?.(chain === id ? 0 : id)}
        className="flex items-center gap-1.5 rounded-xl border border-line-2 bg-black/20 p-2 text-left text-xs text-ink enabled:hover:border-cyan/60 aria-pressed:border-cyan aria-pressed:bg-cyan/10">
        <img alt="" className="h-5 w-5 rounded-full" src={getChainMeta(id)?.logo} />{network(id)}
      </button>)}
    </div>
  )
}

async function availableUsdc() {
  const response = await fetch('https://rollup-dev.spicenet.io/modules/settlements/escrow/balances', {
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw Error('Could not check Elysium liquidity.')
  const { balances } = await response.json() as { balances: { chainToken: string; chainTokenDecimals: number; chainTokenBalance: string }[] }
  const pool = balances.find(b => same(b.chainToken, `evm:${usdc.chainId}:${usdc.address}`) && b.chainTokenDecimals === usdc.decimals)
  return pool ? BigInt(pool.chainTokenBalance) : 0n
}

function Payment({ order, original, cancelled, embedded, owner, onStart, onProof, onBusy, onClose, addToken }:
  Checkout & { order: LockOrder; original?: AcceptedActionStatus; cancelled?: boolean; onStart?: () => void }) {
  const reader = usePublicClient({ chainId: elysium.id })!
  const { connector } = useAccount()
  const [chain, setChain] = useState(0)
  const [search, setSearch] = useState('')
  const [source, setSource] = useState<Asset | null>(null)
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState('')
  const current = useRef(false)
  useEffect(() => {
    current.current = true
    return () => { current.current = false }
  }, [])
  const key = recoveryKey(order)
  const paymentAmount = formatUnits(order.amount, usdc.decimals)
  const buildActionCalls = useCallback((n: bigint, ctx: BuildActionCallsContext) => lockCalls(order, n, ctx), [order])

  async function assertWallet() {
    const [accounts, code, fee] = await Promise.all([
      connector?.getAccounts(), reader.getCode({ address: owner }),
      reader.readContract({ abi: ELYLOCK_ABI, address: locker, functionName: 'lockFee' }),
    ])
    if (!current.current || !same(accounts?.[0], owner)) throw Error('Reconnect the original lock owner.')
    if (code && !/^0xef0100[0-9a-f]{40}$/i.test(code))
      throw Error('Cross-chain locks require a wallet that sends its own transactions. Use the direct Elysium flow for this account.')
    if (order.fee !== fee || order.unlockTime <= nowSec() || order.unlockTime > nowSec() + 36500 * 86400)
      throw Error('The fee or unlock date changed. Check your Elysium balance and review the lock again.')
  }

  async function proof(hash: string) {
    if (!isHash(hash)) throw Error('Waiting for the lock receipt.')
    const id = lockId(order, hash, await reader.getTransactionReceipt({ hash }))
    const [account] = await connector?.getAccounts() ?? []
    if (current.current && same(account, owner)) onProof(id, hash)
  }

  const flow = useSpiceSupply({
    selectedAsset: source && { asset: source, amount: paymentAmount },
    destinationToken: usdc, amountDirection: 'output', paymentAmount, recipient: owner, sourceChains: ids,
    includeExternalWalletAssets: true, includeCrossChainEmbeddedAssets: true, maxSlippage: 0.01,
    actionExecution: { wallet: 'external', recoveryKey: key }, buildActionCalls,
    async beforeSubmit(review) {
      if (!source || review.operationKey !== flow.operationKey || review.feeQuote !== flow.feeQuote
        || !same(flow.assets.externalAddress, owner) || !same(flow.assets.embeddedWalletAddress, embedded))
        throw Error('The wallet or quote changed. Review the latest funding details.')
      const [available, recent] = await Promise.all([
        required > 0n ? availableUsdc() : 0n, relayerService.getWalletActions(embedded), assertWallet(),
      ])
      if (available < required) throw Error('There is not enough USDC available on Elysium for this route.')
      if (await previousLock(recent, key, recoveryStatus)) throw Error('Check your original lock in Resume funding.')
    },
    onSubmit: onStart,
    onSuccess: proof,
  })
  const { assets, fees, quote, status } = flow
  const { preview, sourceSpendCap, externalGasReserve: reserve } = fees
  // The source gas skim is included in the preview, but never drawn from Elysium escrow.
  const required = flow.feeQuote?.batches?.filter(b => b.chainId === usdc.chainId)
    .flatMap(b => b.tokenTransfers ?? []).filter(t => t.from === 'escrow' && same(t.token, usdc.address))
    .reduce((sum, t) => sum + t.amount, 0n) ?? 0n
  const liquidity = useQuery({
    queryKey: ['elysium-usdc-liquidity'], queryFn: availableUsdc, enabled: required > 0n && !original,
    refetchInterval: 30_000, retry: 1,
  })
  const busy = status.isExecuting || status.finalizing || checking
  useEffect(() => { onBusy(busy) }, [onBusy, busy])
  useEffect(() => () => onBusy(false), [onBusy])
  const active = original ?? status.activity.actions.find(a => a.externalExecution?.recoveryKey === key && same(a.user, embedded))
  const execution = active?.externalExecution
  const approval = execution?.calls[0]?.status
  const approved = approval === 'confirmed'
  const delivered = approved || approval === 'prepared' || approval === 'submitted'
  const pending = status.pending || status.submissionStatus === 'unknown' || status.canResumeExternalAction || status.sourceFundingStopped
  const problem = status.error || status.recoveryError || failure

  // Never submit a new payment from recovery. Ask the SDK to reconcile the original nonces only.
  async function reconcile() {
    if (!active || checking) return
    setChecking(true)
    setFailure('')
    try {
      const [accepted, history] = await Promise.all([
        relayerService.getExternalExecution(active.actionId), relayerService.getWalletActions(embedded),
      ])
      if (recoveryKey(originalOrder(accepted, owner)) !== key) throw Error('The original lock has changed.')
      const last = accepted.calls[1]
      if (last.status === 'confirmed' && last.transactionHash) return await proof(last.transactionHash)
      const action = history.find(a => a.actionId === active.actionId && same(a.user, embedded))
      const step = action?.intents[0]?.steps.filter(s => s.chainId === elysium.id).pop()
      const hash = step?.transactionHash
      if (!action || action.intents.length !== 1 || action.status === 'error' || step?.status !== 'success'
        || !hash || !isHash(hash) || accepted.executionMode === 'wallet-envelope'
        || (!accepted.executionMode && accepted.calls.some(c => c.status !== 'unsubmitted'))
        || !status.canResumeExternalAction || status.actionId !== active.actionId)
        throw Error('Waiting for the original funding transaction. Check wallet activity before continuing.')
      const [receipt, balance] = await Promise.all([
        reader.getTransactionReceipt({ hash }),
        reader.readContract({ abi: erc20Abi, address: order.token, functionName: 'balanceOf', args: [owner] }),
      ])
      verifyDelivery(order, embedded, hash, receipt, balance)
      await assertWallet()
      await flow.resumeExternalAction()
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Could not verify your original lock.')
    } finally {
      setChecking(false)
    }
  }

  const details = (
    <dl className="space-y-2 rounded-xl border border-line bg-black/20 p-3 text-xs">
      <Row name="Owner on Elysium" value={shortAddr(owner)} />
      <Row name="Lock amount" value={units(order.amount)} />
      <Row name="Unlock date" value={formatUtc(order.unlockTime)} />
      {order.label && <Row name="Label" value={order.label} />}
      <Row name="Lock fee" value={formatEther(order.fee) + ' HYPE + gas'} />
    </dl>
  )
  if (status.finalizationError) return (
    <div className="space-y-4">
      <p role="alert">The wallet transaction was sent. Verify the receipt without sending funds again.</p>
      {status.txHash && <a href={explorerTx(status.txHash)} target="_blank" rel="noreferrer">View transaction ↗</a>}
      <button className="btn-primary w-full" onClick={flow.retryFinalization}>Check proof</button>
    </div>
  )
  const failed = active?.status === 'error' || execution?.status === 'failed' || execution?.executionMode === 'wallet-envelope'
  if (busy || pending || active || status.step === 'success') return (
    <div className="space-y-4">
      <h3 className="text-xl font-semibold text-ink">{status.finalizing || checking ? 'Verifying your lock' :
        execution?.status === 'complete' ? 'Check your lock' : failed ? 'Check your wallet activity' : approved ? 'Confirm lock' :
          approval === 'prepared' ? 'Approve USDC' : approval === 'submitted' ? 'Confirming approval' : 'Funding your wallet'}</h3>
      {delivered && <p className="text-mint">✓ {units(order.amount)} received on Elysium</p>}
      {details}
      <p role="status">{failed ? 'This lock could not be verified. Check the original transaction and Elysium balance before continuing.' :
        status.sourceFundingNotice || status.statusMsg || 'Checking the original funding and lock transactions…'}</p>
      {execution?.calls.map((call, i) => <Row key={i} name={i ? 'ElyLock' : 'USDC approval'}
        value={call.status === 'unsubmitted' ? 'Waiting' : call.status === 'prepared' ? 'Confirm in wallet' : call.status} />)}
      {problem && <p className="text-ember" role="alert">{problem}</p>}
      {!busy && active && (status.canResumeExternalAction || execution?.status === 'complete') &&
        <button className="btn-primary w-full" onClick={reconcile}>
          {execution?.status === 'complete' ? 'Check proof' : 'Continue original lock'}
        </button>}
      {!busy && <button className="w-full text-ink-3" onClick={onClose}>Back to form</button>}
    </div>
  )

  if (!source) {
    const sources = assets.selectable.filter(a => (!chain || a.chainId === chain) && ids.includes(a.chainId)
      && a._source === 'wallet' && same(a.owner, a.location === 'external' ? owner : embedded)
      && !a.balanceError && !a.balanceStatus && a.balance > 0n
      && !(a.chainId === usdc.chainId && same(a.address, usdc.address) && a.location === 'external')
      && (!search || same(search, a.address)))
    return (
      <div className="space-y-4">
        <h3 className="text-xl font-semibold text-ink">Fund your lock</h3>
        {cancelled && <p>The previous route was cancelled. Check your Spice Flow wallet for funds before paying again.</p>}
        <p>Choose a network and token to receive {units(order.amount)} on Elysium.</p>
        <Row name="Funding network" value={ids.length + ' networks'} />
        <Networks chain={chain} choose={id => { setChain(id); setSearch('') }} />
        {!!chain && <input className="input text-sm" aria-label="Token contract address" placeholder="Find a token by contract address"
          value={search} onChange={e => {
            const value = e.target.value.trim()
            setSearch(value)
            if (isAddress(value)) addToken(chain, value)
          }} />}
        <div className="space-y-2">
          <div className="label">Wallet tokens {chain ? 'on ' + network(chain) : ''}</div>
          {sources.map(a => <button key={assetPositionId(a)} onClick={() => setSource(a)}
            className="flex w-full items-center gap-2 rounded-xl border border-line-2 bg-black/20 p-3 text-left hover:border-cyan/60">
            <Token asset={a} />
            <span className="min-w-0 flex-1 truncate"><strong className="text-ink">{a.symbol}</strong> · {network(a.chainId)}
              <small className="block text-ink-3">{a.location === 'external' ? 'Connected wallet' : 'Spice Flow wallet'} {!a.isNative && shortAddr(a.address)}</small>
            </span>
            <span className="font-mono text-xs">{Number(formatUnits(a.balance, a.decimals)).toLocaleString('en-US', { maximumSignificantDigits: 7 })}</span>
          </button>)}
          {search && !isAddress(search) ? <p>Enter a valid contract address.</p> : !sources.length &&
            <p role="status">{assets.loading || assets.refreshing ? 'Checking balances…' : assets.error || 'No eligible balance here. Try another network.'}</p>}
        </div>
        {problem && <p role="alert" className="text-ember">{problem}</p>}
        <button className="w-full text-ink-3" onClick={onClose}>Back to lock</button>
      </div>
    )
  }

  const quoteError = fees.error || quote.quoteError || flow.capability?.reason
  let costError = quoteError
  if (quoteError && /parent posting/i.test(quoteError))
    costError = 'Spice Flow cannot quote Elysium network fees right now. Come back later for a fresh quote.'
  if (fees.externalGasUnavailable || (quoteError && /no exact-output venue supports chain 99901/i.test(quoteError)))
    costError = `Spice Flow cannot buy gas on Elysium. Keep ${formatEther(order.fee)} HYPE plus gas in your connected wallet and review funding again.`
  const error = problem || costError || (required > 0n && liquidity.isError ? 'Cannot verify Elysium liquidity.' :
    liquidity.data !== undefined && liquidity.data < required ? 'Not enough USDC available on this route.' :
    flow.amount.isInsufficientBalance ? 'Not enough ' + source.symbol + ' for funding and fees.' : null)
  const ready = !error && fees.ready && preview && reserve && sourceSpendCap !== undefined && sourceSpendCap > 0n
    && fees.destinationAmount === order.amount && (required === 0n || liquidity.data !== undefined)
  const gasSource = reserve?.fundingSource
  return (
    <div className="space-y-2.5">
      <h3 className="text-xl font-semibold text-ink">Review funding</h3>
      <div className="rounded-xl border border-cyan/20 bg-cyan/[0.04] px-3">
        <div className="flex items-center gap-2 border-b border-line py-2">
          <Token asset={source} />
          <span className="flex-1 text-xs">From {network(source.chainId)}<small className="block">Maximum spend</small></span>
          <b className="max-w-[60%] break-all text-right font-mono">{ready ? units(sourceSpendCap, source) : '…'}</b>
        </div>
        <div className="flex items-center gap-2 py-2">
          <Token asset={usdc} /><span className="flex-1 text-xs">To Elysium</span>
          <b className="font-mono text-cyan">{units(order.amount)}</b>
        </div>
      </div>
      {ready && <>
        <Row name="Network and bridge costs included" value={units(preview.gasFee + (preview.bridgeFee ?? 0n) - (reserve?.feeAmount ?? 0n), preview)} />
        <Row name="Spicenet fee included" value={units(preview.spicenetFee, preview)} />
        <Row name="HYPE gas reserve per transaction" value={formatEther(reserve.transactionGas) + ' HYPE'} />
        {reserve.nativeAmount > 0n && <>
          <Row name="HYPE delivered for gas" value={formatEther(reserve.nativeAmount)} />
          <Row name={gasSource ? 'Extra gas spend from Spice Flow' : 'Gas purchase included'}
            value={gasSource ? units(gasSource.amount, gasSource.asset) + ' on ' + network(gasSource.asset.chainId) : units(reserve.feeAmount, preview)} />
        </>}
      </>}
      <details className="text-xs">
        <summary className="cursor-pointer text-ink-2">From {shortAddr(source.owner)} · {source.location === 'external' ? 'Connected wallet' : 'Spice Flow'}</summary>
        <div className="mt-2 space-y-1">
          {!source.isNative && <Row name="Source token" value={source.address} />}
          <Row name="Funding wallet" value={embedded} />
          <Row name="Lock owner" value={owner} />
          <Row name="ElyLock" value={locker} />
        </div>
      </details>
      {details}
      <p className="text-xs leading-5">
        Sign the intent (1% max slippage). {source.location === 'external' && <>Confirm funding to your Spice Flow wallet ({shortAddr(embedded)}). Source gas is separate. </>}
        {quote.sourceExactOutputSwap && quote.sourceExactOutputSwap.venue !== 'mapped-transfer' &&
          <>Unused swap funds stay in your Spice Flow wallet{source.isNative && source.symbol === 'ETH' ? ' as WETH' : ''}. </>}
        After delivery, approve {units(order.amount)} and confirm your lock with ElyLock ({shortAddr(locker)}).
      </p>
      {error ? <p role="alert" className="text-ember">{error}</p> : !ready && <p role="status">Checking route and costs…</p>}
      <button className="btn-primary w-full" disabled={!ready || !flow.canExecute}
        onClick={() => void flow.submitPay()}>Continue to wallet →</button>
      <button className="w-full text-ink-3" onClick={() => setSource(null)}>Change funding token</button>
    </div>
  )
}

function Token({ asset }: { asset: Pick<Asset, 'address' | 'chainId' | 'symbol'> }) {
  const logo = getTokenByAddress(asset.address, asset.chainId)?.logo
  return logo ? <img className="h-7 w-7 rounded-full" src={logo} alt="" /> : <span className="text-cyan">{asset.symbol[0]}</span>
}

function Row({ name, value }: { name: string; value: string }) {
  return <div className="flex justify-between gap-2 text-xs">
    <span className="shrink-0 text-ink-3">{name}</span><span className="break-all text-right text-ink">{value}</span>
  </div>
}
