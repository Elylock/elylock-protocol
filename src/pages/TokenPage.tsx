import { useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getAddress, isAddress } from 'viem'
import { Icon } from '../components/icons/Icon'
import { EmptyState } from '../components/PageHeader'
import { LockersTable, SupplyRing, TokenHeader, pctLabel } from '../components/token/TokenParts'
import { useBlockscoutToken } from '../hooks/useBlockscoutToken'
import { toRecord, useTokenMetas } from '../hooks/useExplorerData'
import { useDexToken } from '../hooks/useDex'
import { formatUsd } from '../lib/dex'
import { useReadContract, useReadContracts } from 'wagmi'
import { elysium } from '../config/chain'
import { ELYLOCK_ABI, ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { aggregateTokens, sortViews, toViews } from '../lib/explorerModel'
import { formatDateShort, formatDuration } from '../lib/format'
import { useNow } from '../lib/useNow'
import { setMeta } from '../lib/meta'
import type { LockData } from '../lib/status'
import { Num } from '../components/ui'

const elyLock = { address: ELYLOCK_CONTRACT_ADDRESS, abi: ELYLOCK_ABI, chainId: elysium.id } as const
const MAX_ROWS = 500 // newest locks of one token shown; the summary still reflects what is loaded

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-4 sm:px-5">
      <dt className="label">{label}</dt>
      <dd className="mt-2 font-mono text-[22px] font-medium leading-none tabular-nums text-ink">{children}</dd>
    </div>
  )
}

export default function TokenPage() {
  const { address: raw } = useParams()
  const valid = !!raw && isAddress(raw, { strict: false })
  const token = valid ? (getAddress(raw!) as `0x${string}`) : undefined
  const now = useNow(30_000)

  const idsQ = useReadContract({ ...elyLock, functionName: 'getTokenLocks', args: [token ?? '0x0000000000000000000000000000000000000000'], query: { enabled: isContractDeployed && !!token, refetchInterval: 30_000 } })
  const ids = useMemo(() => ((idsQ.data as readonly bigint[] | undefined) ?? []).slice(-MAX_ROWS), [idsQ.data])
  const locksQ = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...elyLock, functionName: 'getLock', args: [id] }) as const),
    query: { enabled: ids.length > 0, refetchInterval: 30_000 },
  })
  const records = useMemo(() => (locksQ.data ? (locksQ.data as readonly LockData[]).map((l, i) => toRecord(ids[i], l)) : []), [locksQ.data, ids])
  const addrs = useMemo(() => (token ? [token] : []), [token])
  const { metas, isLoading: metaLoading } = useTokenMetas(addrs)
  const meta = token ? metas.get(token.toLowerCase()) : undefined
  const views = useMemo(() => sortViews(toViews(records, metas, now), 'NEWEST'), [records, metas, now])
  const agg = useMemo(() => aggregateTokens(views)[0], [views])
  const holders = useBlockscoutToken(token).data?.holders ?? null
  const dex = useDexToken(token).data ?? null

  useEffect(() => {
    setMeta({ title: meta ? `ElyLock × $${meta.symbol} | locks and burns` : 'Token | ElyLock', description: 'Locks and burns for this token on ElyLock, read live from Elysium.' })
  }, [meta])

  if (!valid || !token) {
    return (
      <div className="container-x py-12">
        <EmptyState icon={<Icon name="alert" size={22} />} title="Not a valid token address" action={<Link to="/app/tokens" className="btn-primary">Browse locked tokens</Link>}>
          Token addresses look like 0x followed by 40 characters.
        </EmptyState>
      </div>
    )
  }
  const loading = idsQ.isLoading || locksQ.isLoading || metaLoading

  return (
    <div className="container-x space-y-6 py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="label flex items-center gap-2">
        <Link to="/app/tokens" className="transition-colors duration-150 hover:text-cyan">LOCKED TOKENS</Link>
        <span aria-hidden>/</span>
        <span className="text-ink-2">{meta ? `$${meta.symbol}` : '…'}</span>
      </nav>

      {meta ? <TokenHeader address={token} meta={meta} /> : <div className="skeleton h-14 w-72" />}

      {!isContractDeployed ? null : idsQ.isError || locksQ.isError ? (
        <EmptyState icon={<Icon name="alert" size={22} />} title="Couldn't read the chain" action={<button className="btn-primary" onClick={() => { idsQ.refetch(); locksQ.refetch() }}>Retry</button>}>
          The Elysium RPCs did not answer. Try again in a moment.
        </EmptyState>
      ) : loading ? (
        <div className="card space-y-3 p-6" aria-busy="true"><div className="skeleton h-28" /><div className="skeleton h-10" /><div className="skeleton h-10" /></div>
      ) : views.length === 0 || !agg || !meta ? (
        <EmptyState icon={<Icon name="lock" size={22} />} title="Nothing locked for this token" action={<Link to={`/app/create?token=${token}`} className="btn-primary">Lock this token</Link>}>
          No one has locked or burned this token on ElyLock yet.
        </EmptyState>
      ) : (
        <>
          <section aria-label="Supply summary" className="card grid items-center gap-6 p-5 md:grid-cols-[auto_minmax(0,1fr)] md:gap-8">
            <div className="mx-auto"><SupplyRing lockedPct={agg.lockedPct} burnedPct={agg.burnedPct} /></div>
            <dl className="grid grid-cols-2 divide-line [&>div]:border-line sm:grid-cols-3 lg:grid-cols-5 md:[&>div]:border-b-0">
              <Stat label="Locked">{pctLabel(agg.lockedPct)}</Stat>
              <Stat label="Burned">{pctLabel(agg.burnedPct)}</Stat>
              <Stat label="Active locks">{agg.active}</Stat>
              <Stat label="Next unlock">
                {agg.nextUnlock ? <span className="text-base">{formatDateShort(agg.nextUnlock)}<span className="block pt-1 text-xs text-ink-3">in {formatDuration(agg.nextUnlock - now).split(' ').slice(0, 2).join(' ')}</span></span> : <span className="text-ink-3">—</span>}
              </Stat>
              {dex?.marketCap !== undefined && <Stat label="Market cap">{formatUsd(dex.marketCap)}</Stat>}
              {dex?.priceUsd !== undefined && <Stat label="Price">{formatUsd(dex.priceUsd)}</Stat>}
              {holders !== null && <Stat label="Holders">{holders.toLocaleString('en-US')}</Stat>}
            </dl>
            {dex?.url ? (
              <a href={dex.url} target="_blank" rel="noopener noreferrer" className="btn-ghost w-fit md:col-span-2">
                <Icon name="external" size={16} /> View chart on DexScreener
              </a>
            ) : null}
            <div className="text-sm text-ink-2 md:col-span-2">
              {meta.decimalsKnown ? (
                <>
                  <Num value={agg.lockedAmount} decimals={meta.decimals} symbol={`$${meta.symbol}`} /> locked
                  {agg.burnedAmount > 0n ? <> · <Num value={agg.burnedAmount} decimals={meta.decimals} symbol={`$${meta.symbol}`} /> burned</> : null}
                  {meta.totalSupply ? <> of <Num value={meta.totalSupply} decimals={meta.decimals} /> total supply</> : null}.
                </>
              ) : (
                <>Token decimals unavailable: amounts are shown in raw units.</>
              )}
            </div>
          </section>

          <section aria-labelledby="lockers">
            <h2 id="lockers" className="mb-4 text-lg font-semibold">Lockers <span className="font-mono text-sm font-normal text-ink-3">{views.length}</span></h2>
            <LockersTable views={views} now={now} />
            {ids.length === MAX_ROWS ? <p className="mt-3 text-xs text-ink-3">Showing the newest {MAX_ROWS} locks of this token.</p> : null}
          </section>
        </>
      )}
    </div>
  )
}
