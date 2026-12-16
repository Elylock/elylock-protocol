import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { Icon, type IconName } from '../components/icons/Icon'
import { ExplorerCard, ExplorerCardSkeleton } from '../components/ExplorerCard'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { NotDeployed } from '../components/NotDeployed'
import { StatsPanel } from '../components/StatsPanel'
import { useAllLocks, useIssuedTimes, useLatestBlock, useTokenMetas } from '../hooks/useExplorerData'
import { isContractDeployed } from '../contract/config'
import { computeStats, sortViews, toViews } from '../lib/explorerModel'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'

function Action({ to, icon, title, body, tone = 'cyan' }: { to: string; icon: IconName; title: string; body: string; tone?: 'cyan' | 'ember' }) {
  return (
    <Link to={to} className="card card-hover group flex items-start gap-4 p-5">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${tone === 'ember' ? 'border-ember/40 text-ember' : 'border-cyan/40 text-cyan'}`}>
        <Icon name={icon} />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-semibold text-ink">
          {title}
          <Icon name="chevron" size={16} className="text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" />
        </span>
        <span className="mt-1 block text-sm text-ink-2">{body}</span>
      </span>
    </Link>
  )
}

export default function Dashboard() {
  const { address, isConnected } = useAccount()
  const now = useNow(30_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const stats = useMemo(() => computeStats(views, all.total ?? views.length, now), [views, all.total, now])
  const { block, updatedAt } = useLatestBlock()

  const mine = useMemo(() => (address ? sortViews(views.filter((l) => l.owner.toLowerCase() === address.toLowerCase()), 'NEWEST').slice(0, 3) : []), [views, address])
  const latest = useMemo(() => sortViews(views, 'NEWEST').slice(0, 3), [views])
  const shown = isConnected ? mine : latest
  const issued = useIssuedTimes(useMemo(() => shown.map((l) => l.id), [shown]))

  useEffect(() => {
    setMeta({ title: 'Dashboard | ELYLOCK' })
  }, [])

  return (
    <div className="container-x space-y-6 py-8 sm:py-10">
      <PageHeader kicker="ELYSIUM · 99901" title="Dashboard">
        Lock or burn a token, then share the certificate. Everything below is live from the chain.
      </PageHeader>

      {!isContractDeployed && <NotDeployed />}

      <StatsPanel stats={stats} loading={all.isLoading} block={block} updatedAt={updatedAt} truncated={all.truncated} />

      <div className="grid gap-4 md:grid-cols-3">
        <Action to="/app/create" icon="lock" title="Lock tokens" body="Lock any ERC20 until a date. Only you can withdraw after it." />
        <Action to="/app/create?mode=burn" icon="flame" title="Burn tokens" body="Send tokens to 0x…dEaD for good, with a public certificate." tone="ember" />
        <Action to="/app/explore" icon="search" title="Verify a lock" body="Search by lock number, token or wallet. No wallet needed." />
      </div>

      <section aria-labelledby="recent">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="recent" className="text-lg font-semibold">{isConnected ? 'Your recent locks' : 'Latest on Elysium'}</h2>
          <Link to={isConnected ? '/app/my-locks' : '/app/explore'} className="tap text-sm text-cyan transition-colors duration-150 hover:text-ink">View all</Link>
        </div>
        {all.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <ExplorerCardSkeleton key={i} />)}</div>
        ) : all.isError ? (
          <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't read the chain" action={<button className="btn-primary" onClick={all.refetch}>Retry</button>}>
            The Elysium RPCs did not answer. Try again in a moment.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState icon={<Icon name="lock" size={22} />} title={isConnected ? 'No locks from this wallet yet' : 'No locks yet'} action={<Link to="/app/create" className="btn-primary">Create a lock</Link>}>
            {isConnected ? 'Create your first lock and get a shareable certificate.' : 'Nothing has been locked on this contract yet.'}
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((l) => <ExplorerCard key={l.id.toString()} lock={l} now={now} issuedAt={issued.data?.get(l.id.toString())} />)}
          </div>
        )}
      </section>
    </div>
  )
}
