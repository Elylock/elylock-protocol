import { Icon } from './icons/Icon'
import { Ticker } from './motion/Ticker'
import { useNow } from '../lib/useNow'
import { MAX_INDEXED } from '../hooks/useExplorerData'
import type { ChainStats } from '../lib/explorerModel'

function Tile({ label, value, hint, loading }: { label: string; value?: number | string; hint?: string; loading?: boolean }) {
  return (
    <div className="bg-card px-4 py-4 sm:px-5">
      <dt className="label">{label}</dt>
      <dd className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-ink">
        {loading || value === undefined ? (
          <span className="skeleton inline-block h-7 w-14 align-middle" />
        ) : typeof value === 'number' ? (
          <Ticker value={value} />
        ) : (
          <span className="text-ink-2">{value}</span>
        )}
      </dd>
      {hint ? <div className="mt-2 text-xs text-ink-3">{hint}</div> : null}
    </div>
  )
}

function ago(seconds: number) {
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  return `${Math.floor(seconds / 60)}m ago`
}

/** Live statistics: every number comes from contract reads (see "How these stats are calculated"). */
export function StatsPanel({
  stats,
  loading,
  block,
  updatedAt,
  truncated,
  className = '',
}: {
  stats?: ChainStats
  loading: boolean
  block?: bigint
  updatedAt?: number
  truncated?: boolean
  className?: string
}) {
  const now = useNow(1000)
  const age = updatedAt ? Math.max(0, now - Math.floor(updatedAt / 1000)) : undefined
  return (
    <section aria-label="Live statistics" className={`card overflow-hidden ${className}`}>
      <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-5">
        <Tile label="Total locks" value={stats?.totalLocks} loading={loading} />
        <Tile label="Active locks" value={stats?.activeLocks} loading={loading} />
        <Tile label="Unlocking 30d" value={stats?.unlockingSoon} loading={loading} />
        <Tile label="Total burns" value={stats?.totalBurns} loading={loading} />
        <Tile label="Unique tokens" value={stats?.uniqueTokens} loading={loading} />
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-xs text-ink-3 sm:px-5">
        <span className="inline-flex items-center gap-2 font-mono">
          <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-teal" aria-hidden />
          {block !== undefined ? `Latest block #${block.toLocaleString('en-US')}` : 'Connecting to Elysium…'}
          {age !== undefined ? ` · updated ${ago(age)}` : ''}
        </span>
        <details className="group relative">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md text-ink-2 transition-colors duration-150 hover:text-ink [&::-webkit-details-marker]:hidden">
            <Icon name="info" size={14} /> How these stats are calculated
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line-2 bg-card-2 p-4 text-left text-[13px] leading-5 text-ink-2 shadow-pop">
            <ul className="space-y-2">
              <li><b className="text-ink">Total locks</b>: <span className="font-mono">lockCount()</span> on the ElyLock contract (every lock and every burn counts once).</li>
              <li><b className="text-ink">Active locks</b>: locks whose tokens are still held by the contract (Locked + Claimable).</li>
              <li><b className="text-ink">Unlocking in 30d</b>: Locked locks with an unlock date in the next 30 days.</li>
              <li><b className="text-ink">Total burns</b>: locks that were burned to 0x…dEaD.</li>
              <li><b className="text-ink">Unique tokens</b>: distinct token contracts across all locks.</li>
              <li><b className="text-ink">Locked value (USD)</b>: shown in the live preview above: DexScreener price × locked amount, priced tokens only.</li>
            </ul>
            <p className="mt-3 text-ink-3">
              Read straight from the chain in your browser and refreshed every 30 seconds.
              {truncated ? ` Only the latest ${MAX_INDEXED.toLocaleString('en-US')} locks are indexed; the total above still counts all of them.` : ''}
            </p>
          </div>
        </details>
      </div>
    </section>
  )
}
