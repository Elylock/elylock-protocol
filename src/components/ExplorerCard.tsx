import { Link } from 'react-router-dom'
import { Icon } from './icons/Icon'
import { StatusBadge, STATUS_META } from './StatusBadge'
import { TokenLogo } from './TokenLogo'
import { Num } from './ui'
import { cleanLabel } from '../lib/sanitize'
import { formatDateShort, formatDuration, formatPct } from '../lib/format'
import { useDexToken } from '../hooks/useDex'
import { formatUsd } from '../lib/dex'
import type { LockView } from '../lib/explorerModel'

export function ExplorerCard({
  lock,
  now,
  issuedAt,
  viewer,
  onWithdraw,
  withdrawing,
  onExtend,
}: {
  lock: LockView
  now: number
  issuedAt?: number
  viewer?: string
  onWithdraw?: (id: bigint) => void
  withdrawing?: boolean
  onExtend?: (l: LockView) => void
}) {
  const { meta, status } = lock
  const dex = useDexToken(lock.token).data
  const left = lock.unlockTime - now
  const total = issuedAt ? lock.unlockTime - issuedAt : 0
  const pct = status === 'LOCKED' && total > 0 ? Math.min(100, Math.max(0, ((now - (issuedAt as number)) / total) * 100)) : undefined
  const supplyPct = formatPct(lock.amount, meta.totalSupply)
  const mine = !!viewer && viewer.toLowerCase() === lock.owner.toLowerCase()
  const days = Math.max(0, Math.floor(left / 86400))

  return (
    <article className="card card-hover flex flex-col gap-4 p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenLogo address={lock.token} symbol={meta.symbol} size={40} />
          <div className="min-w-0">
            <div className="truncate font-semibold text-ink">{meta.name || `$${meta.symbol}`}</div>
            <Link to={`/token/${lock.token}`} className="font-mono text-xs text-ink-3 transition-colors duration-150 hover:text-cyan">
              ${meta.symbol}
            </Link>
          </div>
        </div>
        <StatusBadge status={status} size="sm" />
      </header>

      <div>
        <div className="font-mono text-[26px] font-medium leading-none text-ink">
          {meta.decimalsKnown ? <Num value={lock.amount} decimals={meta.decimals} /> : <span title={lock.amount.toString()}>{lock.amount.toString()}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <span className="font-mono">${meta.symbol}</span>
          {supplyPct ? <span className="rounded-md border border-line-2 px-1.5 py-0.5 font-mono text-ink-2">{supplyPct} of supply</span> : null}
          {dex?.marketCap !== undefined ? <span className="font-mono" title="Market cap (DexScreener)">MC {formatUsd(dex.marketCap)}</span> : null}
          {dex?.priceUsd !== undefined ? <span className="font-mono" title="Price (DexScreener)">{formatUsd(dex.priceUsd)}</span> : null}
        </div>
      </div>

      <div className="space-y-2.5">
        {status === 'BURNED' ? (
          <div className="flex items-center gap-2 text-sm text-ember"><Icon name="flame" size={16} /> Permanently burned</div>
        ) : status === 'UNLOCKED' ? (
          <div className="flex items-center gap-2 text-sm text-ink-2"><Icon name="check" size={16} /> Withdrawn · unlock date {formatDateShort(lock.unlockTime)}</div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 font-mono text-xs text-ink-2">
              <span>
                {issuedAt ? formatDateShort(issuedAt) : <span className="skeleton inline-block h-3 w-16 align-middle" />}
                <span className="px-1.5 text-ink-3" aria-hidden>→</span>
                {formatDateShort(lock.unlockTime)}
              </span>
              <span className={status === 'CLAIMABLE' ? 'text-amber' : 'text-ink'}>
                {status === 'CLAIMABLE' ? 'Claimable' : days >= 1 ? `${days}d left` : `${formatDuration(left).split(' ').slice(0, 2).join(' ')} left`}
              </span>
            </div>
            {pct !== undefined && (
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-label="Time elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                <div className={`h-full rounded-full ${STATUS_META.LOCKED.bar} transition-[width] duration-200`} style={{ width: `${pct}%` }} />
              </div>
            )}
          </>
        )}
      </div>

      <footer className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3 text-xs">
        <span className="min-w-0 truncate text-ink-3">
          <span className="font-mono">Lock #{lock.id.toString()}</span>
          {lock.label ? <span className="text-ink-2"> · {cleanLabel(lock.label)}</span> : null}
        </span>
        <Link to={`/proof/${lock.id}`} className="inline-flex shrink-0 items-center gap-1 font-medium text-cyan transition-colors duration-150 hover:text-ink">
          Certificate <Icon name="chevron" size={14} />
        </Link>
      </footer>

      {mine && (onWithdraw || onExtend) && (status === 'CLAIMABLE' || status === 'LOCKED') && (
        <div className="flex gap-2">
          {status === 'CLAIMABLE' && onWithdraw && (
            <button className="btn-primary flex-1" disabled={withdrawing} onClick={() => onWithdraw(lock.id)}>
              {withdrawing ? 'Withdrawing…' : 'Withdraw'}
            </button>
          )}
          {status === 'LOCKED' && onExtend && (
            <button className="btn-ghost flex-1" onClick={() => onExtend(lock)}>Extend lock</button>
          )}
        </div>
      )}
    </article>
  )
}

export function ExplorerCardSkeleton() {
  return (
    <div className="card flex flex-col gap-4 p-5" aria-hidden>
      <div className="flex items-center gap-3">
        <div className="skeleton h-10 w-10 rounded-full" />
        <div className="space-y-2"><div className="skeleton h-4 w-32" /><div className="skeleton h-3 w-16" /></div>
      </div>
      <div className="skeleton h-7 w-28" />
      <div className="skeleton h-3 w-full" />
      <div className="skeleton h-1.5 w-full" />
    </div>
  )
}
