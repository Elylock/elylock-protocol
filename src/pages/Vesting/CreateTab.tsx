import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatEther, formatUnits, isAddress } from 'viem'
import { useAccount, useBalance } from 'wagmi'
import { ConnectButton } from '../../components/ConnectButton'
import { Icon } from '../../components/icons/Icon'
import { TokenLogo } from '../../components/TokenLogo'
import { NetworkPill } from '../../components/header/HeaderPills'
import { elysium, explorerTx } from '../../config/chain'
import { ZERO_ADDRESS } from '../../config/constants'
import { vestingReady } from '../../contract/vestingConfig'
import { useCreateVesting, useVestingAllowance } from '../../hooks/vesting/useCreateVesting'
import { useVestingFee } from '../../hooks/vesting/useVestingFee'
import { useTokenInfo } from '../../hooks/useTokenInfo'
import { formatAmount, formatUtc, nowSec, safeParseUnits, shortAddr } from '../../lib/format'
import {
  MAX_PERIODS,
  MIN_START_LEAD,
  UNITS,
  describePeriod,
  fromLocalInput,
  previewVesting,
  toLocalInput,
  validateTiming,
  type UnitId,
} from '../../lib/vestingForm'

const DEFAULT_START_LEAD = 10 * 60

export function CreateTab({ onOpenSchedules }: { onOpenSchedules: () => void }) {
  const { address, isConnected, chainId } = useAccount()
  const wrongChain = isConnected && chainId !== elysium.id

  const [tokenInput, setTokenInput] = useState('')
  const [beneficiaryInput, setBeneficiaryInput] = useState('')
  const [amountStr, setAmountStr] = useState('')
  const [startInput, setStartInput] = useState(() => toLocalInput(nowSec() + DEFAULT_START_LEAD))
  const [cliffCount, setCliffCount] = useState('0')
  const [cliffUnit, setCliffUnit] = useState<UnitId>('day')
  const [periodCount, setPeriodCount] = useState('1')
  const [periodUnit, setPeriodUnit] = useState<UnitId>('month')
  const [numPeriods, setNumPeriods] = useState('12')
  const [revocable, setRevocable] = useState(false)
  const [created, setCreated] = useState<{ id: bigint; hash: string }>()
  const [stage, setStage] = useState<'approve' | 'create'>()
  /** Re-evaluates "start must be in the future" while the form stays open. */
  const [now, setNow] = useState(nowSec)
  useEffect(() => {
    const t = window.setInterval(() => setNow(nowSec()), 15_000)
    return () => window.clearInterval(t)
  }, [])

  const token = tokenInput.trim()
  const { info, isLoading: tokenLoading, notAToken } = useTokenInfo(token)
  const { allowance, refetch: refetchAllowance } = useVestingAllowance(token)
  const { fee } = useVestingFee()
  const { data: hype } = useBalance({ address, chainId: elysium.id, query: { enabled: !!address } })
  const tx = useCreateVesting()

  const beneficiary = (beneficiaryInput.trim() || address || '') as string
  const beneficiaryOk = isAddress(beneficiary) && beneficiary.toLowerCase() !== ZERO_ADDRESS
  const amount = info ? safeParseUnits(amountStr, info.decimals) : null

  const timing = useMemo(
    () => validateTiming({ startTime: fromLocalInput(startInput), cliffCount, cliffUnit, periodCount, periodUnit, numPeriods }, now),
    [startInput, cliffCount, cliffUnit, periodCount, periodUnit, numPeriods, now],
  )
  const preview = useMemo(
    () => (timing.timing && amount !== null && amount > 0n ? previewVesting(amount, timing.timing) : undefined),
    [timing.timing, amount],
  )

  const problems = useMemo(() => {
    const p: string[] = []
    if (!info) p.push('token')
    if (!beneficiaryOk) p.push('beneficiary')
    if (amount === null || amount === 0n) p.push('amount')
    else if (info?.balance !== undefined && amount > info.balance) p.push('balance')
    if (Object.keys(timing.errors).length) p.push('timing')
    if (vestingReady && fee === undefined) p.push('feeUnknown')
    else if (fee !== undefined && hype && hype.value < fee) p.push('fee')
    return p
  }, [info, beneficiaryOk, amount, timing.errors, fee, hype])

  const needsApproval = vestingReady && !!info && amount !== null && amount > 0n && (allowance ?? 0n) < amount
  const ready = isConnected && !wrongChain && vestingReady && problems.length === 0
  const sym = info ? `$${info.symbol}` : ''
  const busyText = tx.phase === 'wallet' ? 'Confirm in wallet…' : 'Waiting for confirmation…'

  const onApprove = async () => {
    if (!info || amount === null) return
    setStage('approve')
    try {
      await tx.approveIfNeeded(token as `0x${string}`, amount)
      await refetchAllowance()
    } catch {
      /* surfaced via tx.error */
    } finally {
      setStage(undefined)
    }
  }

  const onCreate = async () => {
    if (!ready || !info || amount === null || !beneficiaryOk) return
    // Re-check the timing against the clock right now: the contract rejects a start in the past.
    const t = validateTiming({ startTime: fromLocalInput(startInput), cliffCount, cliffUnit, periodCount, periodUnit, numPeriods }, nowSec())
    if (!t.timing) {
      setNow(nowSec())
      return
    }
    setStage('create')
    try {
      const r = await tx.create({
        token: token as `0x${string}`,
        beneficiary: beneficiary as `0x${string}`,
        amount,
        startTime: BigInt(t.timing.start),
        cliffDuration: BigInt(t.timing.cliff),
        periodDuration: BigInt(t.timing.period),
        numPeriods: BigInt(t.timing.n),
        revocable,
      })
      setCreated({ id: r.id, hash: r.hash })
    } catch {
      /* surfaced via tx.error */
    } finally {
      setStage(undefined)
    }
  }

  const startAgain = () => {
    setCreated(undefined)
    setAmountStr('')
    tx.reset()
    setStartInput(toLocalInput(nowSec() + DEFAULT_START_LEAD))
  }

  const paste = async () => {
    try {
      setTokenInput((await navigator.clipboard.readText()).trim())
    } catch {
      /* clipboard blocked: paste manually */
    }
  }

  if (created) {
    return (
      <div className="card mx-auto max-w-xl space-y-5 p-6 text-center sm:p-8" role="status">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-mint/40 text-mint"><Icon name="check" size={22} /></span>
        <div>
          <h2 className="text-xl font-semibold">Vesting schedule #{created.id.toString()} created</h2>
          <p className="mt-2 text-sm text-ink-2">
            {info ? `${amount !== null ? formatAmount(amount, info.decimals) : ''} ${sym} ` : ''}is now held by the vesting contract and will be released to{' '}
            <span className="font-mono">{shortAddr(beneficiary)}</span> on the schedule you set.
          </p>
        </div>
        <a href={explorerTx(created.hash)} target="_blank" rel="noreferrer" className="block font-mono text-xs text-ink-3 hover:text-cyan">view transaction ↗</a>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <button className="btn-primary" onClick={onOpenSchedules}>Open My Schedules</button>
          <button className="btn-ghost" onClick={startAgain}>Create another</button>
        </div>
      </div>
    )
  }

  const hasPreview = !!info && !!preview
  const summary = (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="label">Vesting summary</span>
        <NetworkPill />
      </div>
      <div className="mt-4 rounded-xl border border-line bg-black/20 p-4">
        {info ? (
          <div className="flex items-center gap-3">
            <TokenLogo address={token} symbol={info.symbol} size={40} />
            <div className="min-w-0">
              <div className="text-xs text-ink-3">You vest</div>
              <div className="truncate font-mono text-base text-ink">
                {amount !== null && amount > 0n ? formatAmount(amount, info.decimals, 4) : '—'} <span className="text-cyan">{sym}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-sm text-ink-3"><div className="text-ink-2">Nothing selected yet</div>Pick a token to begin</div>
        )}
      </div>
      <dl className="mt-4 space-y-2.5 text-sm">
        <SumRow k="Per period" v={hasPreview ? `${formatAmount(preview.perPeriod, info.decimals, 4)} ${sym}` : '—'} />
        <SumRow k="Periods" v={timing.timing ? `${timing.timing.n} × ${describePeriod(timing.timing.period)}` : '—'} />
        <SumRow k="First unlock" v={hasPreview ? formatUtc(preview.firstUnlock) : '—'} />
        {hasPreview && preview.periodsAtFirstUnlock > 1 && (
          <SumRow k="Released then" v={`${formatAmount(preview.atFirstUnlock, info.decimals, 4)} ${sym} (${preview.periodsAtFirstUnlock} periods)`} />
        )}
        <SumRow k="Ends" v={hasPreview ? formatUtc(preview.end) : '—'} />
        <SumRow k="Beneficiary" v={beneficiaryOk ? shortAddr(beneficiary) : '—'} />
        <SumRow k="Revocable" v={revocable ? 'Yes' : 'No'} />
        <SumRow k="Fee" v={!vestingReady ? '—' : fee === undefined ? 'loading…' : fee === 0n ? 'Free (0 HYPE)' : `${formatEther(fee)} HYPE`} />
      </dl>
      {hasPreview && preview.remainder > 0n && (
        <p className="mt-3 text-xs text-ink-3">The final period also releases the rounding remainder ({formatAmount(preview.remainder, info.decimals, 4)} {sym}), so nothing is left behind.</p>
      )}

      <div className="mt-5 space-y-4 border-t border-line pt-5">
        {!isConnected ? (
          <div className="flex flex-col items-center gap-3 py-2">
            <ConnectButton size="lg" />
            <span className="text-xs text-ink-3">Connect a wallet on Elysium to continue.</span>
          </div>
        ) : wrongChain ? (
          <div className="flex justify-center"><ConnectButton size="lg" /></div>
        ) : !vestingReady ? (
          <button className="btn-ghost w-full py-3.5" disabled>Coming soon · contract not deployed</button>
        ) : needsApproval && problems.length === 0 ? (
          <button className="btn-primary w-full py-3.5" onClick={onApprove} disabled={tx.busy}>
            {tx.busy ? busyText : `Approve ${sym}`}
          </button>
        ) : (
          <button className="btn-primary w-full py-3.5" onClick={onCreate} disabled={!ready || tx.busy}>
            {tx.busy ? busyText : 'Create vesting'}
          </button>
        )}

        {isConnected && !wrongChain && vestingReady && info && problems.includes('fee') && fee !== undefined && (
          <p className="text-center text-sm text-ember">You need at least {formatEther(fee)} HYPE for the fee.</p>
        )}
        {tx.error && <p role="alert" className="rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-sm text-ember">{tx.error}</p>}
        {tx.txHash && tx.busy && (
          <a href={explorerTx(tx.txHash)} target="_blank" rel="noreferrer" className="block text-center font-mono text-xs text-ink-3 hover:text-cyan">view pending tx ↗</a>
        )}
        <ol aria-label="Progress" className="flex items-center justify-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
          {['Approve', 'Create'].map((s, i) => {
            const active = stage === 'approve' ? 0 : stage === 'create' ? 1 : needsApproval ? 0 : 1
            const done = i < active
            const current = i === active
            return (
              <li key={s} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
                <span className={`flex items-center gap-1.5 ${done ? 'text-mint' : current ? 'text-cyan' : 'text-ink-3'}`}>
                  {done ? '✓' : current && tx.busy ? <span className="h-2 w-2 animate-pulseDot rounded-full bg-current" /> : `${i + 1}.`} {s}
                </span>
                {i === 0 && <span className={`h-px w-5 ${done ? 'bg-mint/50' : 'bg-line-2'}`} />}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Only the form fields are disabled while the contract is not deployed; the summary column keeps Connect Wallet usable. */}
      <fieldset disabled={!vestingReady} className="m-0 min-w-0 border-0 p-0">
        <div className="card divide-y divide-line">
          <Step n={1} title="Token">
            <div className="flex gap-2">
              <input className="input font-mono text-sm" placeholder="0x… token contract address" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} spellCheck={false} autoComplete="off" aria-label="Token contract address" />
              <button type="button" onClick={paste} className="btn-ghost shrink-0 px-4">Paste</button>
            </div>
            <div className="mt-3 min-h-[24px] text-sm">
              {!token ? (
                <span className="text-ink-3">Paste the ERC20 contract you want to vest.</span>
              ) : !isAddress(token) ? (
                <span className="text-ember">That doesn&apos;t look like a valid address.</span>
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
                    {info.decimals} decimals · Balance: {info.balance !== undefined ? `${formatAmount(info.balance, info.decimals)} ${sym}` : 'connect wallet'}
                  </span>
                </div>
              ) : null}
            </div>
          </Step>

          <Step n={2} title="Beneficiary">
            <div className="flex gap-2">
              <input className="input font-mono text-sm" placeholder={address ?? '0x… wallet that receives the tokens'} value={beneficiaryInput} onChange={(e) => setBeneficiaryInput(e.target.value)} spellCheck={false} autoComplete="off" aria-label="Beneficiary address" />
              <button type="button" className="btn-ghost shrink-0 px-4" disabled={!address} onClick={() => setBeneficiaryInput('')}>My wallet</button>
            </div>
            <div className="mt-2 text-sm">
              {beneficiaryInput.trim() && !beneficiaryOk ? (
                <span className="text-ember">Enter a valid wallet address (not the zero address).</span>
              ) : beneficiaryOk ? (
                <span className="text-ink-3">
                  Only <span className="font-mono text-ink-2">{shortAddr(beneficiary)}</span> can claim the released tokens{beneficiary.toLowerCase() === address?.toLowerCase() ? ' (your wallet)' : ''}.
                </span>
              ) : (
                <span className="text-ink-3">Defaults to your connected wallet.</span>
              )}
            </div>
          </Step>

          <Step n={3} title="Total amount">
            <div className="relative">
              <input className="input pr-24 text-lg" inputMode="decimal" placeholder="0.0" value={amountStr} onChange={(e) => setAmountStr(e.target.value.replace(',', '.'))} disabled={!info} aria-label="Total amount to vest" />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-cyan/30 bg-cyan/10 px-3 py-2.5 font-mono text-xs font-semibold text-cyan transition hover:bg-cyan/20 disabled:opacity-30"
                disabled={!info || info.balance === undefined}
                onClick={() => info?.balance !== undefined && setAmountStr(formatUnits(info.balance, info.decimals))}
              >
                MAX
              </button>
            </div>
            <div className="mt-2 text-sm">
              {info && amount !== null && amount > 0n ? (
                problems.includes('balance') ? <span className="text-ember">Exceeds your balance.</span> : <span className="text-ink-2">{formatAmount(amount, info.decimals)} <span className="text-cyan">{sym}</span></span>
              ) : amountStr && info && amount === null ? (
                <span className="text-ember">Invalid amount (max {info.decimals} decimals).</span>
              ) : (
                <span className="text-ink-3">{info ? (info.balance === undefined ? 'Connect your wallet to see your balance.' : `How many ${sym} in total?`) : 'Choose a token first.'}</span>
              )}
            </div>
          </Step>

          <Step n={4} title="Start time">
            <input type="datetime-local" className="input" value={startInput} min={toLocalInput(nowSec() + MIN_START_LEAD)} onChange={(e) => setStartInput(e.target.value)} aria-label="Start time" />
            <Hint error={timing.errors.start}>
              {fromLocalInput(startInput) !== null ? <>Your local time. That is <span className="text-ink">{formatUtc(fromLocalInput(startInput) as number)}</span>. Periods are counted from here.</> : 'Pick when the schedule begins.'}
            </Hint>
          </Step>

          <Step n={5} title="Cliff" optional>
            <div className="flex gap-2">
              <input className="input w-28 font-mono" inputMode="numeric" value={cliffCount} onChange={(e) => setCliffCount(e.target.value)} aria-label="Cliff length" />
              <UnitSelect value={cliffUnit} onChange={setCliffUnit} label="Cliff unit" />
            </div>
            <Hint error={timing.errors.cliff}>Nothing can be claimed until the cliff ends. Use 0 for no cliff. Periods that passed during the cliff are released together when it ends.</Hint>
          </Step>

          <Step n={6} title="Release schedule">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-3">Every</span>
              <input className="input w-24 font-mono" inputMode="numeric" value={periodCount} onChange={(e) => setPeriodCount(e.target.value)} aria-label="Period length" />
              <UnitSelect value={periodUnit} onChange={setPeriodUnit} label="Period unit" />
              <span className="text-sm text-ink-3">for</span>
              <input className="input w-24 font-mono" inputMode="numeric" value={numPeriods} onChange={(e) => setNumPeriods(e.target.value)} aria-label="Number of periods" />
              <span className="text-sm text-ink-3">periods</span>
            </div>
            <Hint error={timing.errors.period ?? timing.errors.periods}>
              {`Equal portions, 1 to ${MAX_PERIODS} periods. Total length at most 100 years.`}
            </Hint>
          </Step>

          <Step n={7} title="Revocable">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-2 p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#d8673a]" checked={revocable} onChange={(e) => setRevocable(e.target.checked)} />
              <span className="text-sm">
                <span className="font-medium text-ink">Let me stop future releases</span>
                <span className="mt-1 block text-ink-3">
                  If on, you (the creator) can revoke this schedule at any time: tokens that already vested stay claimable by the beneficiary, and everything not yet vested returns to you. If off, nobody can ever change it, which is what beneficiaries usually want to see.
                </span>
              </span>
            </label>
          </Step>
        </div>
      </fieldset>

      <aside className="space-y-4 lg:sticky lg:top-20">{summary}</aside>
    </div>
  )
}

function Step({ n, title, optional, children }: { n: number; title: string; optional?: boolean; children: ReactNode }) {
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

function Hint({ error, children }: { error?: string; children: ReactNode }) {
  return <div className="mt-2 text-sm">{error ? <span className="text-ember" role="alert">{error}</span> : <span className="text-ink-3">{children}</span>}</div>
}

function UnitSelect({ value, onChange, label }: { value: UnitId; onChange: (u: UnitId) => void; label: string }) {
  return (
    <select className="input w-auto min-w-[10rem]" value={value} onChange={(e) => onChange(e.target.value as UnitId)} aria-label={label}>
      {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
    </select>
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
