import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { Icon } from '../components/icons/Icon'
import { ConnectButton } from '../components/ConnectButton'
import { ExtendLockDialog } from '../components/ExtendLockDialog'
import { ExplorerCard, ExplorerCardSkeleton } from '../components/ExplorerCard'
import { FilterChips } from '../components/FilterChips'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { NotDeployed } from '../components/NotDeployed'
import { useAllLocks, useIssuedTimes, useTokenMetas } from '../hooks/useExplorerData'
import { useLock } from '../hooks/useLock'
import { isContractDeployed } from '../contract/config'
import { filterCounts, matchesFilter, sortViews, toViews, type Filter, type LockView } from '../lib/explorerModel'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'

export default function MyLocks() {
  const { address, isConnected } = useAccount()
  const now = useNow(30_000)
  const all = useAllLocks()
  const tx = useLock()
  const [filter, setFilter] = useState<Filter>('ALL')
  const [withdrawing, setWithdrawing] = useState<bigint>()
  const [extending, setExtending] = useState<LockView>()

  const mineRecords = useMemo(() => (address ? all.records.filter((r) => r.owner.toLowerCase() === address.toLowerCase()) : []), [all.records, address])
  const addrs = useMemo(() => mineRecords.map((r) => r.token), [mineRecords])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => sortViews(toViews(mineRecords, metas, now), 'NEWEST'), [mineRecords, metas, now])
  const counts = useMemo(() => filterCounts(views, now), [views, now])
  const shown = useMemo(() => views.filter((l) => matchesFilter(l, filter, now)), [views, filter, now])
  const issued = useIssuedTimes(useMemo(() => shown.map((l) => l.id), [shown]))

  useEffect(() => {
    setMeta({ title: 'My locks | ELYLOCK' })
  }, [])

  const onWithdraw = async (id: bigint) => {
    setWithdrawing(id)
    try {
      await tx.unlock(id)
      all.refetch()
    } catch {
      /* shown below */
    } finally {
      setWithdrawing(undefined)
    }
  }

  return (
    <div className="container-x space-y-6 py-8 sm:py-10">
      <PageHeader kicker="ELYLOCK / MY LOCKS" title="My locks" actions={<Link to="/app/create" className="btn-primary"><Icon name="plus" size={16} /> New lock</Link>}>
        Every lock and burn created by your wallet. Withdraw once the date passes, or push the date later.
      </PageHeader>

      {!isContractDeployed ? (
        <NotDeployed />
      ) : !isConnected ? (
        <EmptyState icon={<Icon name="wallet" size={22} />} title="Connect your wallet" action={<ConnectButton size="lg" />}>
          Connect the wallet you locked with to see and manage your locks.
        </EmptyState>
      ) : (
        <>
          <FilterChips value={filter} counts={all.isLoading ? undefined : counts} onChange={setFilter} />
          {tx.error && <p role="alert" className="rounded-xl border border-ember/30 bg-ember/10 px-4 py-3 text-sm text-ember">{tx.error}</p>}

          {all.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <ExplorerCardSkeleton key={i} />)}</div>
          ) : all.isError ? (
            <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't load your locks" action={<button className="btn-primary" onClick={all.refetch}>Retry</button>}>
              The Elysium RPCs did not answer. Your locks are safe on-chain.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState icon={<Icon name="lock" size={22} />} title={views.length === 0 ? 'No locks yet' : 'No locks in this filter'} action={views.length === 0 ? <Link to="/app/create" className="btn-primary">Create a lock</Link> : <button className="btn-ghost" onClick={() => setFilter('ALL')}>Show all</button>}>
              {views.length === 0 ? 'Create your first lock and get a shareable certificate.' : 'Try another filter.'}
            </EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((l) => (
                <ExplorerCard
                  key={l.id.toString()}
                  lock={l}
                  now={now}
                  issuedAt={issued.data?.get(l.id.toString())}
                  viewer={address}
                  onWithdraw={onWithdraw}
                  withdrawing={withdrawing === l.id}
                  onExtend={setExtending}
                />
              ))}
            </div>
          )}
        </>
      )}

      {extending && (
        <ExtendLockDialog
          open
          lockId={extending.id}
          unlockTime={BigInt(extending.unlockTime)}
          label={extending.label}
          onClose={() => setExtending(undefined)}
          onDone={all.refetch}
        />
      )}
    </div>
  )
}
