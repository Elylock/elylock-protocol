import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons/Icon'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { NotDeployed } from '../components/NotDeployed'
import { Pager } from '../components/Pager'
import { TokensTable } from '../components/token/TokenParts'
import { useAllLocks, useTokenMetas } from '../hooks/useExplorerData'
import { useDexMap } from '../hooks/useDex'
import { isContractDeployed } from '../contract/config'
import { aggregateTokens, pinElylock, toViews, type TokenAggregate } from '../lib/explorerModel'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'

type TSort = 'PCT' | 'NEWEST' | 'NEXT'
const PER_PAGE = 20

const sorters: Record<TSort, (a: TokenAggregate, b: TokenAggregate) => number> = {
  // Tokens with an unknown supply sort last.
  PCT: (a, b) => (b.lockedPct ?? -1) - (a.lockedPct ?? -1),
  NEWEST: (a, b) => (a.newestId < b.newestId ? 1 : -1),
  NEXT: (a, b) => (a.nextUnlock ?? Infinity) - (b.nextUnlock ?? Infinity),
}

export default function Tokens() {
  const now = useNow(30_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas, isLoading: metaLoading } = useTokenMetas(addrs)
  const rows = useMemo(() => aggregateTokens(toViews(all.records, metas, now)), [all.records, metas, now])
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<TSort>('PCT')
  const [page, setPage] = useState(0)

  useEffect(() => {
    setMeta({ title: 'Locked tokens | ElyLock', description: 'Every token with a lock or burn on ElyLock.' })
  }, [])

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    const f = t ? rows.filter((a) => a.meta.symbol.toLowerCase().includes(t) || a.meta.name.toLowerCase().includes(t) || a.meta.address.toLowerCase() === t) : rows
    return pinElylock([...f].sort(sorters[sort]), (a) => a.meta)
  }, [rows, q, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * PER_PAGE, current * PER_PAGE + PER_PAGE)
  const { map: dex } = useDexMap(useMemo(() => shown.map((a) => a.meta.address), [shown]))

  return (
    <div className="container-x space-y-6 py-8 sm:py-10">
      <PageHeader kicker="ELYLOCK / TOKENS" title="Locked tokens">
        Every token with at least one lock or burn, with how much of its supply is locked.
      </PageHeader>

      {!isContractDeployed ? (
        <NotDeployed />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative block flex-1">
              <span className="sr-only">Search tokens</span>
              <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
              <input className="input pl-10" placeholder="Search symbol, name or token address" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} spellCheck={false} autoComplete="off" />
            </label>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <span className="label">Sort</span>
              <select className="input w-full min-w-[12rem] sm:w-auto" value={sort} onChange={(e) => { setSort(e.target.value as TSort); setPage(0) }}>
                <option value="PCT">% of supply locked</option>
                <option value="NEWEST">Newest</option>
                <option value="NEXT">Next unlock</option>
              </select>
            </label>
          </div>

          {all.isError ? (
            <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't read the chain" action={<button className="btn-primary" onClick={all.refetch}>Retry</button>}>
              The Elysium RPCs did not answer. Try again in a moment.
            </EmptyState>
          ) : all.isLoading || (metaLoading && rows.length === 0) ? (
            <div className="card space-y-3 p-5" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-12" />)}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={<Icon name="coins" size={22} />} title="No tokens yet" action={<Link to="/app/create" className="btn-primary">Lock a token</Link>}>
              Tokens appear here after their first lock or burn.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState icon={<Icon name="search" size={22} />} title="No tokens match" action={<button className="btn-ghost" onClick={() => setQ('')}>Clear search</button>}>
              Try a different symbol, name or address.
            </EmptyState>
          ) : (
            <>
              <TokensTable rows={shown} now={now} dex={dex} />
              <Pager page={current} pages={pages} onChange={setPage} />
              <p className="text-center text-xs text-ink-3">{filtered.length.toLocaleString('en-US')} token{filtered.length === 1 ? '' : 's'}</p>
            </>
          )}
        </>
      )}
    </div>
  )
}
