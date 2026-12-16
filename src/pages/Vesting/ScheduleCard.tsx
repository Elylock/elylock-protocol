import { Addr, Num } from '../../components/ui'
import { Icon } from '../../components/icons/Icon'
import { TokenLogo } from '../../components/TokenLogo'
import type { TokenMeta } from '../../lib/explorerModel'
import { formatAmount, formatDateShort, formatDuration, formatUtc } from '../../lib/format'
import { describePeriod } from '../../lib/vestingForm'
import { claimableAmount, nextUnlockTime, scheduleStatus, vestedAmount } from '../../lib/vestingModel'
import type { VestingRecord } from '../../hooks/vesting/useUserVestings'
import { RoleBadge, VestingStatusBadge } from './VestingStatusBadge'

const pct = (part: bigint, total: bigint) => (total <= 0n ? 0 : Math.min(100, Number((part * 10_000n) / total) / 100))

export function ScheduleCard({
  v,
  meta,
  now,
  viewer,
  claiming,
  revoking,
  busy,
  onClaim,
  onRevoke,
}: {
  v: VestingRecord
  meta?: TokenMeta
  now: number
  viewer?: string
  claiming: boolean
  revoking: boolean
  /** Any vesting tx in flight: disables the other buttons. */
  busy: boolean
  onClaim: (id: bigint) => void
  onRevoke: (v: VestingRecord) => void
}) {
  const status = scheduleStatus(v, now)
  const vested = vestedAmount(v, now)
  const claimable = claimableAmount(v, now)
  const next = nextUnlockTime(v, now)
  const me = viewer?.toLowerCase()
  const isBeneficiary = !!me && v.beneficiary.toLowerCase() === me
  const isCreator = !!me && v.creator.toLowerCase() === me
  const symbol = meta?.symbol ?? 'TOKEN'
  const decimals = meta?.decimals ?? 0
  const known = meta?.decimalsKnown ?? false
  const amt = (x: bigint) => (known ? <Num value={x} decimals={decimals} /> : <span title="Token decimals unknown: raw units">{x.toString()}</span>)
  const end = Number(v.startTime + v.periodDuration * v.numPeriods)
  const vestedPct = pct(vested, v.totalAmount)
  const claimedPct = pct(v.claimedAmount, v.totalAmount)
  const canClaim = isBeneficiary && claimable > 0n
  const canRevoke = isCreator && v.revocable && !v.revoked && status !== 'completed'

  return (
    <article className="card card-hover flex flex-col gap-4 p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenLogo address={v.token} symbol={symbol} size={40} />
          <div className="min-w-0">
            <div className="truncate font-semibold text-ink">{meta?.name || `$${symbol}`}</div>
            <div className="font-mono text-xs text-ink-3">${symbol}</div>
          </div>
        </div>
        <VestingStatusBadge status={status} />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <RoleBadge creator={isCreator} beneficiary={isBeneficiary} />
        {v.revocable ? <span className="rounded-md border border-ember/30 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ember">Revocable</span> : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Stat k={v.revoked ? 'Total (after revoke)' : 'Total'} v={amt(v.totalAmount)} />
        <Stat k="Vested" v={amt(vested)} />
        <Stat k="Claimed" v={amt(v.claimedAmount)} />
        <Stat k="Claimable now" v={<span className={claimable > 0n ? 'text-amber' : ''}>{amt(claimable)}</span>} />
      </dl>

      <div className="space-y-2">
        <div
          className="relative h-1.5 overflow-hidden rounded-full bg-white/[0.06]"
          role="progressbar"
          aria-label="Vested share"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(vestedPct)}
        >
          <div className="absolute inset-y-0 left-0 rounded-full bg-teal/40 transition-[width] duration-200" style={{ width: `${vestedPct}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-teal transition-[width] duration-200" style={{ width: `${claimedPct}%` }} />
        </div>
        <div className="flex items-center justify-between gap-3 font-mono text-xs text-ink-2">
          <span>{vestedPct.toFixed(vestedPct % 1 === 0 ? 0 : 1)}% vested</span>
          <span className="text-ink-3">{claimedPct.toFixed(claimedPct % 1 === 0 ? 0 : 1)}% claimed</span>
        </div>
      </div>

      <div className="text-sm">
        {status === 'revoked' ? (
          <div className="flex items-center gap-2 text-ember"><Icon name="alert" size={16} /> Revoked: the unvested part went back to the creator.</div>
        ) : status === 'completed' ? (
          <div className="flex items-center gap-2 text-ink-2"><Icon name="check" size={16} /> Fully vested on {formatDateShort(end)}</div>
        ) : next !== null ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink-3">Next unlock</span>
            <span className="text-right font-mono text-xs text-ink" title={formatUtc(next)}>
              {formatDateShort(next)} · in {formatDuration(Number(next) - now).split(' ').slice(0, 2).join(' ')}
            </span>
          </div>
        ) : null}
      </div>

      <footer className="mt-auto space-y-1.5 border-t border-line pt-3 text-xs text-ink-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono">Schedule #{v.id.toString()}</span>
          <span className="font-mono">{formatDateShort(v.startTime)} → {formatDateShort(end)}</span>
        </div>
        <div>
          {v.numPeriods.toString()} × {describePeriod(Number(v.periodDuration))}
          {v.cliffDuration > 0n ? ` · cliff ${describePeriod(Number(v.cliffDuration))}` : ''}
        </div>
        <div className="flex flex-wrap items-center gap-x-4">
          <span className="inline-flex items-center gap-1">Creator <Addr address={v.creator} label="creator address" /></span>
          <span className="inline-flex items-center gap-1">Beneficiary <Addr address={v.beneficiary} label="beneficiary address" /></span>
        </div>
      </footer>

      {(canClaim || canRevoke) && (
        <div className="flex gap-2">
          {canClaim && (
            <button className="btn-primary flex-1" disabled={busy} onClick={() => onClaim(v.id)}>
              {claiming ? 'Claiming…' : `Claim ${known ? formatAmount(claimable, decimals, 4) : claimable.toString()} $${symbol}`}
            </button>
          )}
          {canRevoke && (
            <button className="btn-ghost flex-1" disabled={busy} onClick={() => onRevoke(v)}>
              {revoking ? 'Revoking…' : 'Revoke'}
            </button>
          )}
        </div>
      )}
    </article>
  )
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="label">{k}</dt>
      <dd className="mt-1 font-mono text-[15px] text-ink">{v}</dd>
    </div>
  )
}

export function ScheduleCardSkeleton() {
  return (
    <div className="card flex flex-col gap-4 p-5" aria-hidden>
      <div className="flex items-center gap-3">
        <div className="skeleton h-10 w-10 rounded-full" />
        <div className="space-y-2"><div className="skeleton h-4 w-32" /><div className="skeleton h-3 w-16" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3"><div className="skeleton h-9" /><div className="skeleton h-9" /><div className="skeleton h-9" /><div className="skeleton h-9" /></div>
      <div className="skeleton h-1.5 w-full" />
      <div className="skeleton h-3 w-2/3" />
    </div>
  )
}
