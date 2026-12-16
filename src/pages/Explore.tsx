import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/icons/Icon'
import { ExplorerCard, ExplorerCardSkeleton } from '../components/ExplorerCard'
import { FilterChips } from '../components/FilterChips'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { NotDeployed } from '../components/NotDeployed'
import { Pager } from '../components/Pager'
import { StatsPanel } from '../components/StatsPanel'
import { useAllLocks, useIssuedTimes, useLatestBlock, useTokenMetas } from '../hooks/useExplorerData'
import { isContractDeployed } from '../contract/config'
import { computeStats, filterCounts, matchesFilter, matchesQuery, sortViews, toViews, type Filter, type Sort } from '../lib/explorerModel'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'

const PER_PAGE = 12
const SORTS: { id: Sort; label: string }[] = [
  { id: 'NEWEST', label: 'Newest' },
  { id: 'OLDEST', label: 'Oldest' },
  { id: 'UNLOCK_SOONEST', label: 'Unlock soonest' },
  { id: 'LARGEST', label: 'Largest (% of supply)' },
]

export default function Explore() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [sort, setSort] = useState<Sort>('NEWEST')
  const [page, setPage] = useState(0)
  const now = useNow(30_000)

  useEffect(() => {
    setMeta({ title: 'Explore & verify | ElyLock', description: 'Every lock and burn on ElyLock, read live from Elysium.' })
  }, [])

  const all = useAllLocks()
  const tokenAddrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(tokenAddrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const stats = useMemo(() => computeStats(views, all.total ?? views.length, now), [views, all.total, now])
  const { block, updatedAt } = useLatestBlock()

  const searched = useMemo(() => views.filter((l) => matchesQuery(l, q)), [views, q])
  const counts = useMemo(() => filterCounts(searched, now), [searched, now])
  const list = useMemo(() => sortViews(searched.filter((l) => matchesFilter(l, filter, now)), sort), [searched, filter, sort, now])
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE))
  const current = Math.min(page, pages - 1)
  const shown = list.slice(current * PER_PAGE, current * PER_PAGE + PER_PAGE)
  const issued = useIssuedTimes(useMemo(() => shown.map((l) => l.id), [shown]))

  const onQuery = (v: string) => {
    setQ(v)
    setPage(0)
    const next = new URLSearchParams(params)
    if (v) next.set('q', v)
    else next.delete('q')
    setParams(next, { replace: true })
  }

  return (
    <div className="container-x space-y-6 py-8 sm:py-10">
      <PageHeader kicker="ELYLOCK / EXPLORE" title="Explore & verify">
        Search by token address, wallet address or lock number. Every figure is read live from Elysium.
      </PageHeader>

      {!isContractDeployed ? (
        <NotDeployed />
      ) : (
        <>
          <StatsPanel stats={stats} loading={all.isLoading} block={block} updatedAt={updatedAt} truncated={all.truncated} />

          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="relative block flex-1">
                <span className="sr-only">Search locks</span>
                <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
                <input
                  className="input pl-10 font-mono text-sm"
                  placeholder="Address, lock # or symbol"
                  value={q}
                  onChange={(e) => onQuery(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <span className="label">Sort</span>
                <select className="input w-full min-w-[12rem] sm:w-auto" value={sort} onChange={(e) => { setSort(e.target.value as Sort); setPage(0) }}>
                  {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            </div>
            <FilterChips value={filter} counts={all.isLoading ? undefined : counts} onChange={(f) => { setFilter(f); setPage(0) }} />
          </div>

          {all.isError ? (
            <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't read the chain" action={<button className="btn-primary" onClick={all.refetch}>Retry</button>}>
              The Elysium RPCs did not answer. Nothing is lost: locks live on-chain.
            </EmptyState>
          ) : all.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <ExplorerCardSkeleton key={i} />)}</div>
          ) : views.length === 0 ? (
            <EmptyState icon={<Icon name="lock" size={22} />} title="No locks yet" action={<Link to="/app/create" className="btn-primary">Create the first lock</Link>}>
              Nothing has been locked or burned on this contract yet.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState icon={<Icon name="search" size={22} />} title="No locks match" action={<button className="btn-ghost" onClick={() => { onQuery(''); setFilter('ALL') }}>Clear search and filters</button>}>
              Try another address, lock number or filter.
            </EmptyState>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
                {shown.map((l) => (
                  <ExplorerCard key={l.id.toString()} lock={l} now={now} issuedAt={issued.data?.get(l.id.toString())} />
                ))}
              </div>
              <Pager page={current} pages={pages} onChange={setPage} />
              <p className="text-center text-xs text-ink-3">{list.length.toLocaleString('en-US')} result{list.length === 1 ? '' : 's'} · {PER_PAGE} per page</p>
            </>
          )}
        </>
      )}
    </div>
  )
}
