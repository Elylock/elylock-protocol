import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { formatEther, formatUnits, isAddress } from 'viem'
import { useAccount, useBalance } from 'wagmi'
import { ConnectButton } from '../components/ConnectButton'
import { Icon } from '../components/icons/Icon'
import { NotDeployed } from '../components/NotDeployed'
import { useTokenInfo } from '../hooks/useTokenInfo'
import { useProtocolStats } from '../hooks/useGetLock'
import { useLock } from '../hooks/useLock'
import { elysium, explorerTx } from '../config/chain'
import { isContractDeployed } from '../contract/config'
import { Modal } from '../components/Modal'
import { TokenLogo } from '../components/TokenLogo'
import { NetworkPill } from '../components/header/HeaderPills'
import { useHypePrice } from '../hooks/useHeaderData'
import { formatAmount, formatPct, nowSec, safeParseUnits } from '../lib/format'
import { setMeta } from '../lib/meta'
import type { LockOrder } from '../flow/lock'

const Funding = lazy(() => import('../flow/Funding'))

type Mode = 'LOCK' | 'BURN'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const isoDay = (d: Date) => d.toISOString().slice(0, 10)
const tomorrowIso = () => isoDay(new Date(Date.now() + 86400_000))
/** yyyy-mm-dd → unix seconds at 00:00 UTC */
const dayToUnix = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 1000)
const prettyDay = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}, 00:00 UTC`
}
const PRESETS = [
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 182 },
  { label: '1Y', days: 365 },
  { label: '2Y', days: 730 },
]

/** true from the lg breakpoint up: the summary is a sticky column there and a bottom sheet below. */
function useIsDesktop() {
  const q = '(min-width: 1024px)'
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setV(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return v
}

export default function CreateLock() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { address, isConnected, chainId } = useAccount()
  const wrongChain = isConnected && chainId !== elysium.id

  const [tokenInput, setTokenInput] = useState(params.get('token') ?? '')
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'burn' ? 'BURN' : 'LOCK')
  const [amountStr, setAmountStr] = useState('')
  const [day, setDay] = useState('')
  const [label, setLabel] = useState('')
  const [pendingBurnId, setPendingBurnId] = useState<bigint>()
  const [burnDialog, setBurnDialog] = useState(false)
  const [burnAck, setBurnAck] = useState(false)
  /** Which tx of the flow is in flight (drives the step indicator). */
  const [stage, setStage] = useState<'approve' | 'lock' | 'burn'>()

  useEffect(() => {
    setMeta({ title: 'Create a lock | ELYLOCK', description: 'Lock or burn any ERC20 on Elysium chain.' })
  }, [])

  const token = tokenInput.trim()
  const { info, isLoading: tokenLoading, notAToken, refetch: refetchToken } = useTokenInfo(token)
  // Live fee from the contract (display + balance check). The tx itself re-reads lockFee() at send time.
  const { lockFee: fee } = useProtocolStats()
  const { data: hype } = useBalance({ address, chainId: elysium.id, query: { enabled: !!address } })
  const tx = useLock()
  const { data: hypeUsd } = useHypePrice()
  const desktop = useIsDesktop()
  const [sheet, setSheet] = useState(false)
  const [funding, setFunding] = useState<{ owner: `0x${string}`; order?: LockOrder }>()
  const [fundingBusy, setFundingBusy] = useState(false)
  const closeFunding = useCallback(() => setFunding(undefined), [])
  const showProof = useCallback((id: bigint, hash: string) => {
    nav(`/proof/${id}?new=1&kind=lock&tx=${hash}`)
  }, [nav])

  const amount = info ? safeParseUnits(amountStr, info.decimals) : null
  const unlockTime = mode === 'LOCK' ? (day ? dayToUnix(day) : null) : nowSec() + 86400

  const problems = useMemo(() => {
    const p: string[] = []
    if (!info) return ['token']
    if (amount === null || amount === 0n) p.push('amount')
    else if (info.balance !== undefined && amount > info.balance) p.push('balance')
    if (mode === 'LOCK' && (!day || dayToUnix(day) <= nowSec())) p.push('date')
    if (isContractDeployed && fee === undefined) p.push('feeUnknown')
    else if (fee !== undefined && hype && hype.value < fee) p.push('fee')
    if (label.length > 64) p.push('label')
    return p
  }, [info, amount, mode, day, hype, fee, label])

  const needsApproval = !!info && amount !== null && amount > 0n && (info.allowance ?? 0n) < amount
  const ready = isConnected && !wrongChain && isContractDeployed && problems.length === 0

  const canFund = mode === 'LOCK' && isContractDeployed && address && info && fee !== undefined
    && amount !== null && amount > 0n && unlockTime && problems.every(p => p === 'balance' || p === 'fee')
  const openFunding = (resume = false) => {
    if (!address || tx.busy) return
    setSheet(false)
    if (resume) setFunding({ owner: address })
    else if (canFund && amount && unlockTime && fee !== undefined) {
      setFunding({ owner: address, order: {
        owner: address, token: token as `0x${string}`, amount, unlockTime: BigInt(unlockTime), label: label.trim(), fee,
      } })
    }
  }

  const onApprove = async () => {
    if (funding || !info || amount === null) return
    setStage('approve')
    try {
      await tx.approve(token as `0x${string}`, amount)
      await refetchToken()
    } catch {
      /* surfaced via tx.error */
    } finally {
      setStage(undefined)
    }
  }

  /** LOCK: lock() → proof. BURN: only ever called from the confirmation dialog. */
  const runLockFlow = async () => {
    if (funding || !info || amount === null || unlockTime === null) return
    try {
      setStage('lock')
      const { id, hash: lockHash } = await tx.lock(token as `0x${string}`, amount, BigInt(unlockTime), label.trim())
      let hash = lockHash
      if (mode === 'BURN') {
        setPendingBurnId(id)
        setStage('burn')
        hash = await tx.burn(id)
      }
      // The proof page shows a success banner with this tx link immediately, before any RPC read.
      nav(`/proof/${id}?new=1&kind=${mode === 'BURN' ? 'burn' : 'lock'}&tx=${hash}`)
    } catch {
      /* surfaced via tx.error */
    } finally {
      setStage(undefined)
    }
  }

  const retryBurn = async () => {
    if (pendingBurnId === undefined) return
    setStage('burn')
    try {
      const hash = await tx.burn(pendingBurnId)
      nav(`/proof/${pendingBurnId}?new=1&kind=burn&tx=${hash}`)
    } catch {
      /* surfaced via tx.error */
    } finally {
      setStage(undefined)
    }
  }

  const onConfirm = () => {
    if (mode === 'BURN') {
      setBurnAck(false)
      setBurnDialog(true)
      return
    }
    void runLockFlow()
  }

  const confirmBurnFromDialog = () => {
    setBurnDialog(false)
    if (pendingBurnId !== undefined) void retryBurn()
    else void runLockFlow()
  }

  const sym = info ? `$${info.symbol}` : ''
  const busyText = tx.phase === 'wallet' ? 'Confirm in wallet…' : 'Waiting for confirmation…'
  const setPct = (p: bigint) => info?.balance !== undefined && setAmountStr(formatUnits((info.balance * p) / 100n, info.decimals))
  const feeNum = fee === undefined ? undefined : Number(formatEther(fee))
  const feeUsd = feeNum !== undefined && hypeUsd ? feeNum * hypeUsd : undefined
  const paste = async () => {
    try {
      setTokenInput((await navigator.clipboard.readText()).trim())
    } catch {
      /* clipboard blocked: paste manually */
    }
  }
  const actionBlock = (
          <div className="space-y-5">
            <div className="rounded-xl border border-line bg-black/20 p-4 text-sm">
              <Row
                k={`${mode === 'LOCK' ? 'Lock' : 'Burn'} fee`}
                v={!isContractDeployed ? '—' : fee === undefined ? 'loading…' : fee === 0n ? 'Free (0 HYPE)' : `${formatEther(fee)} HYPE`}
              />
              <Row k="Network gas" v="Paid in HYPE" />
              {mode === 'BURN' && <Row k="Transactions" v="approve → lock → burn" />}
              {hype && (
                <Row
                  k="Your HYPE"
                  v={`${Number(formatEther(hype.value)).toLocaleString('en-US', { maximumFractionDigits: 4 })} HYPE`}
                  warn={fee !== undefined && hype.value < fee}
                />
              )}
            </div>

            {!isConnected ? (
              <div className="flex flex-col items-center gap-3 py-2">
                <ConnectButton size="lg" />
                <span className="text-xs text-ink-3">Connect a wallet on Elysium to continue.</span>
              </div>
            ) : canFund && problems.includes('balance') ? (
              <button className="btn-primary w-full py-3.5" onClick={() => openFunding()} disabled={tx.busy}>
                Fund from another chain →
              </button>
            ) : wrongChain ? (
              <div className="flex justify-center">
                <ConnectButton size="lg" />
              </div>
            ) : !isContractDeployed ? (
              <button className="btn-ghost w-full py-3.5" disabled>
                Coming soon · contract not deployed
              </button>
            ) : pendingBurnId !== undefined ? (
              <button
                className="btn-ember w-full py-3.5"
                onClick={() => {
                  setBurnAck(false)
                  setBurnDialog(true)
                }}
                disabled={tx.busy}
              >
                {tx.busy ? busyText : `Burn lock #${pendingBurnId} (step 3 of 3)`}
              </button>
            ) : needsApproval && problems.length === 0 ? (
              <button className="btn-primary w-full py-3.5" onClick={onApprove} disabled={tx.busy}>
                {tx.busy ? busyText : `Approve ${sym}`}
              </button>
            ) : (
              <button
                className={`${mode === 'LOCK' ? 'btn-primary' : 'btn-ember'} w-full py-3.5`}
                onClick={onConfirm}
                disabled={!ready || tx.busy}
              >
                {tx.busy ? busyText : mode === 'LOCK' ? 'Confirm Lock' : 'Confirm Burn…'}
              </button>
            )}

            {mode === 'LOCK' && isConnected && isContractDeployed && (
              <div className="flex flex-col items-center gap-2 text-sm text-cyan">
                {canFund && !problems.includes('balance') && (
                  <button onClick={() => openFunding()} disabled={tx.busy}>Fund from another chain →</button>
                )}
                <button className="text-xs text-ink-3 hover:text-cyan" onClick={() => openFunding(true)} disabled={tx.busy}>Resume funding</button>
              </div>
            )}
            {isConnected && !wrongChain && isContractDeployed && info && problems.includes('fee') && fee !== undefined && (
              <p className="text-center text-sm text-ember">You need at least {formatEther(fee)} HYPE for the fee.</p>
            )}
            {isConnected && !wrongChain && isContractDeployed && info && problems.includes('feeUnknown') && (
              <p className="text-center text-sm text-ink-3">Reading the current fee from the contract…</p>
            )}
            {tx.error && (
              <p className="rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-sm text-ember">{tx.error}</p>
            )}
            {tx.txHash && tx.busy && (
              <a href={explorerTx(tx.txHash)} target="_blank" rel="noreferrer" className="block text-center font-mono text-xs text-ink-3 hover:text-cyan">
                view pending tx ↗
              </a>
            )}

            <Progress
              mode={mode}
              approved={!needsApproval && amount !== null && amount > 0n}
              locked={pendingBurnId !== undefined}
              stage={stage}
              busy={tx.busy}
            />
          </div>
  )
  const hasAmount = !!info && amount !== null && amount > 0n
  const summary = (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="label">Lock summary</span>
        <NetworkPill />
      </div>
      <div className="mt-4 rounded-xl border border-line bg-black/20 p-4">
        {info ? (
          <div className="flex items-center gap-3">
            <TokenLogo address={token} symbol={info.symbol} size={40} />
            <div className="min-w-0">
              <div className="text-xs text-ink-3">You {mode === 'LOCK' ? 'lock' : 'burn'}</div>
              <div className="truncate font-mono text-base text-ink">{hasAmount ? formatAmount(amount as bigint, info.decimals, 4) : '—'} <span className="text-cyan">{sym}</span></div>
            </div>
          </div>
        ) : (
          <div className="text-sm text-ink-3"><div className="text-ink-2">Nothing selected yet</div>Pick a token to begin</div>
        )}
      </div>
      <dl className="mt-4 space-y-2.5 text-sm">
        <SumRow k="Type" v={mode === 'LOCK' ? 'Token lock' : 'Token burn'} />
        <SumRow k="Deposit" v={info && hasAmount ? `${formatAmount(amount as bigint, info.decimals, 4)} ${sym}` : '—'} />
        <SumRow k="% of supply" v={info && hasAmount && info.totalSupply ? formatPct(amount as bigint, info.totalSupply) || '—' : '—'} />
        <SumRow k="Fee" v={feeNum === undefined ? 'loading…' : `${feeNum} HYPE${feeUsd !== undefined ? ` (≈ ${feeUsd.toFixed(2)})` : ''}`} />
        <SumRow k="Unlocks" v={mode === 'BURN' ? 'Burned right away' : day && dayToUnix(day) > nowSec() ? prettyDay(day) : '—'} />
      </dl>
      <p className="mt-4 border-t border-line pt-3 text-xs leading-5 text-ink-3">Locked tokens can&apos;t be released early by anyone, including ElyLock. Only your wallet can withdraw after the date.</p>
    </div>
  )


  return (
    <div className="container-x py-10 sm:py-14">
      <div className="mx-auto max-w-[1100px]">
        <div className="label">ELYLOCK / CREATE</div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          {mode === 'LOCK' ? 'Lock tokens' : 'Burn tokens'}
          <span className="font-display text-gradient">.</span>
        </h1>
        <p className="mt-2 text-ink-2">
          {mode === 'LOCK'
            ? 'Tokens stay in the ElyLock contract until the unlock date. Only you can withdraw them.'
            : 'Tokens are sent to 0x…dEaD and can never be recovered. You get a proof page for the burn.'}
        </p>

        {!isContractDeployed && <div className="mt-6"><NotDeployed /></div>}

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[190px_minmax(0,1fr)_340px]">
          <TypeRail mode={mode} onMode={setMode} disabled={tx.busy || pendingBurnId !== undefined} />

        <div className="card divide-y divide-line">
          {/* STEP 1 — TOKEN */}
          <Step n={1} title="Token">
            <div className="flex gap-2">
              <input
                className="input font-mono text-sm"
                placeholder="0x… token contract address"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              <button type="button" onClick={paste} className="btn-ghost shrink-0 px-4">Paste</button>
            </div>
            <div className="mt-3 min-h-[24px] text-sm">
              {!token ? (
                <span className="text-ink-3">Paste the ERC20 contract you want to {mode === 'LOCK' ? 'lock' : 'burn'}.</span>
              ) : !isAddress(token) ? (
                <span className="text-ember">That doesn't look like a valid address.</span>
              ) : tokenLoading ? (
                <span className="skeleton inline-block h-5 w-56" />
              ) : notAToken ? (
                <span className="text-ember">No ERC20 found at this address on Elysium.</span>
              ) : info ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan/20 bg-cyan/[0.04] px-4 py-3">
                  <span className="flex items-center gap-3 font-semibold">
                    <TokenLogo address={token} symbol={info.symbol} size={32} />
                    <span>{info.name} <span className="text-cyan">({sym})</span></span>
                  </span>
                  <span className="font-mono text-xs text-ink-2">
                    Balance: {info.balance !== undefined ? `${formatAmount(info.balance, info.decimals)} ${sym}` : 'connect wallet'}
                  </span>
                </div>
              ) : null}
            </div>
          </Step>

          {/* STEP 2 — ACTION */}
          <Step n={2} title="Action">
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-black/30 p-1.5">
              {(['LOCK', 'BURN'] as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  disabled={tx.busy || pendingBurnId !== undefined}
                  aria-pressed={mode === m}
                  className={`rounded-xl px-4 py-3 text-sm font-semibold tracking-wide transition ${
                    mode === m
                      ? m === 'LOCK'
                        ? 'bg-cyan/15 text-cyan ring-1 ring-cyan/40'
                        : 'bg-ember/15 text-ember ring-1 ring-ember/40'
                      : 'text-ink-2 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon name={m === 'LOCK' ? 'lock' : 'flame'} size={16} className="mr-1.5 inline align-[-3px]" />{m}
                  <span className="mt-0.5 block text-[11px] font-normal tracking-normal opacity-70">
                    {m === 'LOCK' ? 'unlock after a date' : 'permanent, irreversible'}
                  </span>
                </button>
              ))}
            </div>
          </Step>

          {/* STEP 3 — AMOUNT */}
          <Step n={3} title="Amount">
            <div className="relative">
              <input
                className="input pr-24 text-lg"
                inputMode="decimal"
                placeholder="0.0"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(',', '.'))}
                disabled={!info}
              />
              <button
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-cyan/30 bg-cyan/10 px-3 py-2.5 font-mono text-xs font-semibold text-cyan transition hover:bg-cyan/20 disabled:opacity-30"
                disabled={!info || info.balance === undefined}
                onClick={() => info?.balance !== undefined && setAmountStr(formatUnits(info.balance, info.decimals))}
              >
                MAX
              </button>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {([25n, 50n, 75n, 100n] as bigint[]).map((p) => (
                <button key={String(p)} type="button" disabled={!info || info.balance === undefined} onClick={() => setPct(p)} className="min-h-[40px] rounded-xl border border-line-2 font-mono text-xs text-ink-2 transition-colors duration-150 hover:border-cyan/40 hover:text-cyan disabled:opacity-30">
                  {p === 100n ? 'MAX' : `${p}%`}
                </button>
              ))}
            </div>
            <div className="mt-2 text-sm">
              {info && amount !== null && amount > 0n ? (
                problems.includes('balance') ? (
                  <span className="text-ember">{mode === 'LOCK' ? 'Fund from another chain to cover this amount.' : 'Exceeds your balance.'}</span>
                ) : (
                  <span className="text-ink-2">
                    {formatAmount(amount, info.decimals)} <span className="text-cyan">{sym}</span>
                  </span>
                )
              ) : amountStr && info && amount === null ? (
                <span className="text-ember">Invalid amount (max {info.decimals} decimals).</span>
              ) : (
                <span className="text-ink-3">{info ? (info.balance === undefined ? 'Connect your wallet to see your balance.' : `How many ${sym}?`) : 'Choose a token first.'}</span>
              )}
            </div>
          </Step>

          {/* STEP 4 — UNLOCK DATE (LOCK only) */}
          {mode === 'LOCK' && (
            <Step n={4} title="Unlock date">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input type="date" className="input sm:flex-1" min={tomorrowIso()} value={day} onChange={(e) => setDay(e.target.value)} />
                <div className="flex gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className="flex-1 rounded-xl border border-line-2 px-3 py-2 font-mono text-xs text-ink-2 transition hover:border-cyan/40 hover:text-cyan sm:flex-none"
                      onClick={() => setDay(isoDay(new Date(Date.now() + p.days * 86400_000)))}
                    >
                      +{p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2 text-sm">
                {day ? (
                  dayToUnix(day) <= nowSec() ? (
                    <span className="text-ember">Pick a date from tomorrow onward.</span>
                  ) : (
                    <span className="text-ink-2">
                      Tokens unlock on <span className="text-ink">{prettyDay(day)}</span>
                    </span>
                  )
                ) : (
                  <span className="text-ink-3">Earliest: tomorrow. Unlocks at 00:00 UTC on the chosen day.</span>
                )}
              </div>
            </Step>
          )}

          {/* STEP 5 — LABEL */}
          <Step n={mode === 'LOCK' ? 5 : 4} title="Label" optional>
            <input
              className="input"
              placeholder='e.g. "Team Tokens", "Dev Allocation"'
              value={label}
              maxLength={64}
              onChange={(e) => setLabel(e.target.value)}
            />
          </Step>

        </div>

          {desktop && (
            <aside className="space-y-4 lg:sticky lg:top-20">
              {summary}
              <div className="card p-5">{actionBlock}</div>
            </aside>
          )}
        </div>

        {!desktop && (
          <>
            <div className="h-24" aria-hidden />
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line-2 bg-bg/95 p-3 backdrop-blur-sm">
              <div className="mx-auto flex max-w-[1100px] items-center gap-3">
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate font-mono text-ink">{info && hasAmount ? `${formatAmount(amount as bigint, info.decimals, 2)} ${sym}` : 'Lock summary'}</div>
                  <div className="truncate text-xs text-ink-3">{mode === 'BURN' ? 'Burned right away' : day && dayToUnix(day) > nowSec() ? `Unlocks ${prettyDay(day)}` : 'Fill in the steps above'}</div>
                </div>
                <button className="btn-primary px-5" onClick={() => setSheet(true)}>Review</button>
              </div>
            </div>
            {createPortal(<Modal open={sheet} onClose={() => !tx.busy && setSheet(false)} title="Lock summary" locked={tx.busy}>
              <div className="max-h-[70vh] space-y-4 overflow-y-auto">
                {summary}
                {actionBlock}
              </div>
            </Modal>, document.body)}
          </>
        )}

        {createPortal(<Modal open={!!funding} onClose={closeFunding} title="Spice Flow" locked={fundingBusy}>
          <div className="absolute right-6 top-6 flex items-center gap-3">
            <img width="26" height="26" src="/spicenet.svg" alt="" />
            {!fundingBusy && <button aria-label="Close funding" className="text-xl text-ink-3" onClick={closeFunding}>×</button>}
          </div>
          {funding && (
            <div className="max-h-[72dvh] overflow-y-auto text-sm text-ink-2">
              {address?.toLowerCase() !== funding.owner.toLowerCase() ? (
                <p role="alert">Reconnect the original wallet to check funding. No payment will be retried automatically.</p>
              ) : (
                <Suspense fallback={<p role="status">Loading Spice Flow…</p>}>
                  <Funding {...funding} onClose={closeFunding} onBusy={setFundingBusy} onProof={showProof} />
                </Suspense>
              )}
            </div>
          )}
        </Modal>, document.body)}

        <Modal open={burnDialog} onClose={() => setBurnDialog(false)} title="Burn tokens forever?" tone="danger">
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border border-ember/30 bg-ember/10 p-4">
              <div className="text-2xl font-semibold text-ink">
                <Icon name="flame" size={22} className="mr-2 inline align-[-4px] text-ember" />{amount && info ? formatAmount(amount, info.decimals) : ''} <span className="text-ember">{sym}</span>
              </div>
              <p className="mt-2 text-ink-2">
                will be sent to <span className="font-mono">0x…dEaD</span>. Nobody, including you and ElyLock, can ever recover them.
              </p>
            </div>
            <ol className="space-y-1 text-ink-2">
              <li>{pendingBurnId !== undefined ? '✓ Lock created' : '1. Lock transaction (pays the fee)'}</li>
              <li>{pendingBurnId !== undefined ? `→ Burn lock #${pendingBurnId}` : '2. Burn transaction (irreversible)'}</li>
            </ol>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-2 p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#d8673a]" checked={burnAck} onChange={(e) => setBurnAck(e.target.checked)} />
              <span>I understand this is permanent and cannot be undone.</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-ghost" onClick={() => setBurnDialog(false)}>Cancel</button>
              <button className="btn-ember" disabled={!burnAck} onClick={confirmBurnFromDialog}>Burn forever</button>
            </div>
          </div>
        </Modal>

        <p className="mt-6 text-center text-sm text-ink-3">
          Already locked? <Link to="/app/my-locks" className="text-cyan hover:underline">See my locks →</Link>
        </p>
      </div>
    </div>
  )
}

function Step({ n, title, optional, children }: { n: number; title: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div className="p-5 sm:p-7">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-6 w-6 place-items-center rounded-full border border-cyan/30 bg-cyan/10 font-mono text-[11px] text-cyan">{n}</span>
        <span className="font-semibold">{title}</span>
        {optional && <span className="label">optional</span>}
      </div>
      {children}
    </div>
  )
}

function Row({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-ink-3">{k}</span>
      <span className={`font-mono ${warn ? 'text-ember' : 'text-ink-2'}`}>{v}</span>
    </div>
  )
}

/** Step indicator. LOCK: Approve → Lock → Proof. BURN: Approve → Lock → Burn. */
function Progress({
  mode,
  approved,
  locked,
  stage,
  busy,
}: {
  mode: Mode
  approved: boolean
  locked: boolean
  stage?: 'approve' | 'lock' | 'burn'
  busy: boolean
}) {
  const steps = mode === 'LOCK' ? ['Approve', 'Lock', 'Proof'] : ['Approve', 'Lock', 'Burn']
  // index of the step currently waiting / in flight
  const active = stage === 'approve' ? 0 : stage === 'lock' ? 1 : stage === 'burn' ? 2 : locked ? 2 : approved ? 1 : 0
  return (
    <ol aria-label="Progress" className="flex items-center justify-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
      {steps.map((s, i) => {
        const done = i < active
        const current = i === active
        const color = done ? 'text-mint' : current ? (mode === 'BURN' && i === 2 ? 'text-ember' : 'text-cyan') : 'text-ink-3'
        return (
          <li key={s} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
            <span className={`flex items-center gap-1.5 ${color}`}>
              {done ? '✓' : current && busy ? <span className="h-2 w-2 animate-pulseDot rounded-full bg-current" /> : `${i + 1}.`} {s}
            </span>
            {i < steps.length - 1 && <span className={`h-px w-5 ${done ? 'bg-mint/50' : 'bg-line-2'}`} />}
          </li>
        )
      })}
    </ol>
  )
}

function SumRow({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-right font-mono text-[13px] text-ink">{v}</dd>
    </div>
  )
}

/** Left rail: what are you locking? Lock and burn switch the form mode, vesting links to its own page; the rest say SOON. */
function TypeRail({ mode, onMode, disabled }: { mode: Mode; onMode: (m: Mode) => void; disabled: boolean }) {
  const items: { label: string; sub: string; icon: 'lock' | 'flame' | 'clock' | 'layers'; mode?: Mode; to?: string }[] = [
    { label: 'Token lock', sub: 'ERC-20, one unlock date', icon: 'lock', mode: 'LOCK' },
    { label: 'Token burn', sub: 'Permanent, irreversible', icon: 'flame', mode: 'BURN' },
    { label: 'Vesting', sub: 'Linear release', icon: 'clock', to: '/app/vesting' },
    { label: 'Uniswap V3 / V4', sub: 'Liquidity positions', icon: 'layers' },
  ]
  return (
    <nav aria-label="What are you locking?" className="hidden lg:block">
      <div className="label mb-3">What are you locking?</div>
      <ul className="space-y-2">
        {items.map((i) => {
          const live = !!i.mode || !!i.to
          const active = i.mode === mode
          const className = `flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors duration-150 ${active ? (i.mode === 'BURN' ? 'border-ember/40 bg-ember/10' : 'border-cyan/40 bg-cyan/10') : live ? 'border-line hover:border-line-2' : 'cursor-default border-line opacity-60'}`
          const body = (
            <>
              <Icon name={i.icon} size={18} className={`mt-0.5 ${active ? (i.mode === 'BURN' ? 'text-ember' : 'text-cyan') : 'text-ink-3'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{i.label}</span>
                <span className="block text-xs text-ink-3">{i.sub}</span>
              </span>
              {!live && <span className="rounded-md border border-line-2 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.12em] text-ink-3">SOON</span>}
            </>
          )
          return (
            <li key={i.label}>
              {i.to && !disabled ? (
                <Link to={i.to} className={className}>{body}</Link>
              ) : (
                <button
                  type="button"
                  disabled={!live || disabled}
                  aria-pressed={i.mode ? active : undefined}
                  onClick={() => i.mode && onMode(i.mode)}
                  className={className}
                >
                  {body}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
