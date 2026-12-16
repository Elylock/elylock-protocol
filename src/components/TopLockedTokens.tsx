import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './icons/Icon'
import { EmptyState } from './PageHeader'
import { TokenLogo } from './TokenLogo'
import { SupplyBar, pctLabel } from './token/TokenParts'
import { Num } from './ui'
import { useDexMap } from '../hooks/useDex'
import { useAllLocks, useTokenMetas } from '../hooks/useExplorerData'
import { aggregateTokens, rankTokens, toViews, type RankedToken } from '../lib/explorerModel'
import { formatUsd } from '../lib/dex'
import { formatDateShort } from '../lib/format'
import { useNow } from '../lib/useNow'

export function LeaderboardTable({ rows }: { rows: RankedToken[] }) {
  return (
    <div>
      <div className="hidden overflow-hidden rounded-2xl border border-line md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Top locked tokens ranked by market cap</caption>
          <thead className="bg-card-2">
            <tr className="label">
              {['#', 'Token', 'Market cap', 'Price', '% locked on ElyLock', 'Total locked', 'Next unlock', ''].map((h, i) => (
                <th key={i} scope="col" className="px-4 py-3 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ agg, dex }, i) => (
              <tr key={agg.meta.address} className="transition-colors duration-150 hover:bg-white/[0.02]">
                <td className="px-4 py-3 font-mono text-ink-3">{i + 1}</td>
                <td className="px-4 py-3">
                  <Link to={`/token/${agg.meta.address}`} className="flex items-center gap-3">
                    <TokenLogo address={agg.meta.address} symbol={agg.meta.symbol} size={36} />
                    <span className="min-w-0">
                      <span className="block max-w-[12rem] truncate font-medium text-ink">{agg.meta.name || `$${agg.meta.symbol}`}</span>
                      <span className="font-mono text-xs text-ink-3">${agg.meta.symbol}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono tabular-nums">{formatUsd(dex?.marketCap)}</td>
                <td className="px-4 py-3 font-mono tabular-nums text-ink-2">{formatUsd(dex?.priceUsd)}</td>
                <td className="px-4 py-3">
                  <div className="w-32"><div className="mb-1.5 font-mono text-xs text-ink-2">{pctLabel(agg.lockedPct)}</div><SupplyBar lockedPct={agg.lockedPct} /></div>
                </td>
                <td className="px-4 py-3 font-mono">{agg.meta.decimalsKnown ? <Num value={agg.lockedAmount} decimals={agg.meta.decimals} /> : agg.lockedAmount.toString()}</td>
                <td className="px-4 py-3 font-mono text-xs text-ink-2">{agg.nextUnlock ? formatDateShort(agg.nextUnlock) : '—'}</td>
                <td className="px-4 py-3 text-right">
                  {dex?.url ? (
                    <a href={dex.url} target="_blank" rel="noopener noreferrer" className="tap inline-flex items-center gap-1 text-xs text-cyan transition-colors duration-150 hover:text-ink" aria-label={`Chart for ${agg.meta.symbol} on DexScreener`}>
                      Chart <Icon name="external" size={13} />
                    </a>
                  ) : (
                    <span className="text-xs text-ink-3" title="No DexScreener pair yet">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ol className="space-y-3 md:hidden">
        {rows.map(({ agg, dex }, i) => (
          <li key={agg.meta.address} className="card p-4">
            <div className="flex items-center gap-3">
              <span className="w-5 font-mono text-sm text-ink-3">{i + 1}</span>
              <Link to={`/token/${agg.meta.address}`} className="flex min-w-0 flex-1 items-center gap-3">
                <TokenLogo address={agg.meta.address} symbol={agg.meta.symbol} size={36} />
                <span className="min-w-0"><span className="block truncate font-medium text-ink">{agg.meta.name || `$${agg.meta.symbol}`}</span><span className="font-mono text-xs text-ink-3">${agg.meta.symbol}</span></span>
              </Link>
              {dex?.url ? <a href={dex.url} target="_blank" rel="noopener noreferrer" className="text-xs text-cyan" aria-label={`Chart for ${agg.meta.symbol} on DexScreener`}>Chart</a> : null}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="label">Market cap</dt><dd className="mt-1 font-mono">{formatUsd(dex?.marketCap)}</dd></div>
              <div><dt className="label">Price</dt><dd className="mt-1 font-mono text-ink-2">{formatUsd(dex?.priceUsd)}</dd></div>
              <div className="col-span-2"><dt className="label">% locked on ElyLock</dt><dd className="mt-1"><div className="mb-1.5 font-mono text-xs text-ink-2">{pctLabel(agg.lockedPct)}</div><SupplyBar lockedPct={agg.lockedPct} /></dd></div>
            </dl>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Landing leaderboard: tokens with an ACTIVE lock on ElyLock, ranked by market cap (DexScreener), top 10. */
export function TopLockedTokens() {
  const now = useNow(60_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const aggs = useMemo(() => aggregateTokens(toViews(all.records, metas, now)).filter((a) => a.active > 0), [all.records, metas, now])
  const { map: dex, isLoading: dexLoading } = useDexMap(useMemo(() => aggs.map((a) => a.meta.address), [aggs]))
  const rows = useMemo(() => rankTokens(aggs, dex), [aggs, dex])
  const loading = all.isLoading || (aggs.length > 0 && dexLoading && dex.size === 0)

  return (
    <section aria-labelledby="top-locked" className="container-x mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label">Leaderboard</div>
          <h2 id="top-locked" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">Top locked tokens</h2>
          <p className="mt-2 max-w-xl text-sm text-ink-2">Tokens with an active lock on ElyLock, ranked by market cap. Prices from DexScreener, refreshed every minute.</p>
        </div>
        <Link to="/app/tokens" className="tap inline-flex items-center gap-1 text-sm font-medium text-cyan transition-colors duration-150 hover:text-ink">View all <Icon name="chevron" size={16} /></Link>
      </div>

      <div className="mt-6">
        {all.isError ? (
          <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't read the chain" action={<button className="btn-primary" onClick={all.refetch}>Retry</button>}>
            The Elysium RPCs did not answer. Try again in a moment.
          </EmptyState>
        ) : loading ? (
          <div className="card space-y-3 p-5" aria-busy="true">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-12" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<Icon name="lock" size={22} />} title="No active locks yet" action={<Link to="/app/create" className="btn-primary">Lock a token</Link>}>
            The first token locked on ElyLock will appear here.
          </EmptyState>
        ) : (
          <>
            <LeaderboardTable rows={rows} />
            <p className="mt-3 text-xs text-ink-3">Tokens without a DexScreener pair show “—” and rank after priced tokens, by % of supply locked.</p>
          </>
        )}
      </div>
    </section>
  )
}
