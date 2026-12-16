import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../icons/Icon'
import { TokenLogo } from '../TokenLogo'
import { Ticker } from '../motion/Ticker'
import { prefersReduced, useInView, useMorph } from '../../lib/motion'
import { useActivity } from '../../hooks/useActivity'
import { useDexMap } from '../../hooks/useDex'
import { useAllLocks, useTokenMetas } from '../../hooks/useExplorerData'
import { computeStats, toViews } from '../../lib/explorerModel'
import { autoBuckets, compactUsd, defaultRange, lockedTotals, type ActivityEvent, type ChartRange, type TokenValue } from '../../lib/landingModel'
import { formatDateShort, formatShort } from '../../lib/format'
import { cleanSymbol } from '../../lib/sanitize'
import { useNow } from '../../lib/useNow'

const SIDE: { label: string; icon: IconName; badge?: 'LIVE' | 'SOON'; active?: boolean; to?: string }[] = [
  { label: 'Dashboard', icon: 'dashboard', active: true, to: '/app' },
  { label: 'Explore', icon: 'compass', to: '/app/explore' },
  { label: 'Locks', icon: 'lock', badge: 'LIVE', to: '/app/create' },
  { label: 'Burns', icon: 'flame', badge: 'LIVE', to: '/app/create?mode=burn' },
  { label: 'Vesting', icon: 'clock', badge: 'LIVE', to: '/app/vesting' },
  { label: 'LP', icon: 'layers', badge: 'SOON' },
]

const RANGES: { id: ChartRange; label: string }[] = [
  { id: '7D', label: '7D' },
  { id: '30D', label: '30D' },
  { id: 'ALL', label: 'Since launch' },
]

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const p2 = (n: number) => String(n).padStart(2, '0')
function fmtBucket(t: number, unit: 'hour' | 'day', short = false): string {
  const d = new Date(t * 1000)
  const date = `${MON[d.getUTCMonth()]} ${d.getUTCDate()}${short ? '' : `, ${d.getUTCFullYear()}`}`
  return unit === 'hour' ? `${date}, ${p2(d.getUTCHours())}:00 UTC` : date
}

function ActivityChart({ events, now }: { events: ActivityEvent[]; now: number }) {
  const [range, setRange] = useState<ChartRange>(() => defaultRange(events, now))
  const [hover, setHover] = useState<number | null>(null)
  const [ref, seen] = useInView<HTMLDivElement>()
  const [settled, setSettled] = useState(false)
  const { buckets: data, unit } = useMemo(() => autoBuckets(events, now, range), [events, now, range])
  const n = data.length
  const max = Math.max(1, ...data.map((d) => d.locks + d.burns))
  const maxCum = Math.max(1, data[n - 1]?.cumulative ?? 1)
  const hd = hover !== null ? data[hover] : null
  const total = data.reduce((s, d) => s + d.locks + d.burns, 0)

  // After the first reveal the per-bar stagger is switched off, so changing range feels instant and smooth.
  useEffect(() => {
    if (!seen) return
    const t = window.setTimeout(() => setSettled(true), 1500)
    return () => window.clearTimeout(t)
  }, [seen])

  const norm = useMemo(() => data.map((d) => d.cumulative / maxCum), [data, maxCum])
  const curve = useMorph(norm)
  const yOf = (v: number) => 100 - v * 86 - 8
  const xOf = (i: number) => ((i + 0.5) / Math.max(1, curve.length)) * 100
  const pts = curve.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ')
  const lastY = yOf(curve[curve.length - 1] ?? 0)
  const lastX = xOf(curve.length - 1)
  const hoverY = hover !== null ? yOf(curve[hover] ?? 0) : 0
  const label =
    range === 'ALL' ? 'since launch' : range === '7D' ? 'last 7 days' : 'last 30 days'

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="label">Activity</div>
          <div className="mt-1 text-sm text-ink-2">
            <span className="tabular-nums text-ink">{total.toLocaleString('en-US')}</span> new locks and burns · {label}
            {unit === 'hour' ? ' · hourly' : ''}
          </div>
        </div>
        <div role="group" aria-label="Chart range" className="flex rounded-xl border border-line-2 p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={range === r.id}
              onClick={() => {
                setRange(r.id)
                setHover(null)
              }}
              className={`min-h-[36px] rounded-[9px] px-3 font-mono text-[11px] tracking-[0.1em] transition-colors duration-200 ${range === r.id ? 'bg-white/[0.09] text-ink' : 'text-ink-3 hover:text-ink'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={ref}
        className={`relative mt-4 h-[176px] ${seen ? 'chart-in' : ''}`}
        role="img"
        aria-label={`${unit === 'hour' ? 'Hourly' : 'Daily'} locks and burns, ${label}. ${total} events in range.`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setHover(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))))
        }}
      >
        {/* faint grid */}
        <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((g) => (
            <div key={g} className="h-px bg-white/[0.05]" />
          ))}
        </div>

        {/* bars */}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {data.map((d, i) => {
            const h = ((d.locks + d.burns) / max) * 100
            const latest = i === n - 1 && h > 0
            return (
              <div key={i} className="relative flex h-full flex-1 items-end" style={{ ['--i' as string]: settled ? 0 : Math.min(i, 24) }}>
                <div
                  className={`bar flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] ${hover === i ? 'brightness-125' : ''}`}
                  style={{
                    height: `${h}%`,
                    minHeight: h > 0 ? 3 : 0,
                    transition: 'transform var(--dur-slow) var(--ease-out), height 520ms var(--ease-out), filter 200ms',
                    filter: latest ? 'drop-shadow(0 0 3px rgba(86, 179, 158,.35))' : undefined,
                  }}
                >
                  {d.burns > 0 && <div className="bg-ember" style={{ flex: d.burns }} />}
                  {d.locks > 0 && <div className="bg-teal" style={{ flex: d.locks }} />}
                </div>
                {h === 0 && <div className="absolute bottom-0 h-px w-full bg-line-2" />}
              </div>
            )
          })}
        </div>

        {/* cumulative line: gradient fill, draw-in stroke, glowing end dot */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="lp-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#5FB8AE" stopOpacity="0.22" />
              <stop offset="1" stopColor="#5FB8AE" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`${xOf(0)},100 ${pts} ${xOf(curve.length - 1)},100`} fill="url(#lp-fill)" style={{ opacity: seen ? 1 : 0, transition: 'opacity 900ms var(--ease-out) 700ms' }} />
          <polyline
            points={pts}
            fill="none"
            stroke="#5FB8AE"
            strokeWidth={1.6}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            pathLength={1}
            style={{ strokeDasharray: 1, strokeDashoffset: seen ? 0 : 1, transition: 'stroke-dashoffset 1.4s var(--ease-in-out) 0.25s' }}
          />
        </svg>
        <span
          aria-hidden
          className="dot-pulse pointer-events-none absolute z-[1] h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan"
          style={{ left: `${lastX}%`, top: `${lastY}%`, opacity: seen ? 1 : 0, transition: 'opacity 400ms 1.4s' }}
        />

        {/* crosshair + tooltip */}
        {hd && hover !== null && (
          <>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-cyan/40" style={{ left: `${xOf(hover)}%` }} />
            <span aria-hidden className="pointer-events-none absolute z-[1] h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan bg-bg" style={{ left: `${xOf(hover)}%`, top: `${hoverY}%` }} />
            <div
              className="pointer-events-none absolute -top-2 z-10 w-44 rounded-xl border border-line-2 bg-card-2 px-3 py-2 text-xs shadow-pop"
              style={{ left: `clamp(88px, ${xOf(hover)}%, calc(100% - 88px))`, transform: 'translate(-50%, -100%)' }}
            >
              <div className="font-mono text-ink-3">{fmtBucket(hd.day, unit)}</div>
              <div className="mt-1 flex justify-between"><span className="text-teal">Locks</span><span className="tabular-nums">{hd.locks}</span></div>
              <div className="flex justify-between"><span className="text-ember">Burns</span><span className="tabular-nums">{hd.burns}</span></div>
              <div className="mt-1 flex justify-between border-t border-line pt-1"><span className="text-cyan">Cumulative</span><span className="tabular-nums">{hd.cumulative}</span></div>
            </div>
          </>
        )}
      </div>
      <div className="mt-2 flex justify-between gap-2 font-mono text-[10px] text-ink-3">
        <span>{data[0] ? fmtBucket(data[0].day, unit, true) : ''}</span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-teal" /> locks</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-ember" /> burns</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-px w-3 bg-cyan" /> cumulative</span>
        </span>
        <span>{data[n - 1] ? fmtBucket(data[n - 1].day, unit, true) : ''}</span>
      </div>
    </div>
  )
}

/** Token rows under the chart: slide in with stagger once on screen, values tick up, hover lifts. Strings are escaped React text. */
export function PreviewRows({ rows, loading }: { rows: TokenValue[]; loading?: boolean }) {
  const [ref, seen] = useInView<HTMLUListElement>()
  return (
    <ul ref={ref} className={`mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line ${seen ? 'rows-in' : ''}`}>
      {loading ? (
        Array.from({ length: 3 }).map((_, i) => <li key={i} className="skeleton h-[60px] rounded-none" />)
      ) : rows.length === 0 ? (
        <li className="px-4 py-8 text-center text-sm text-ink-3">No active locks yet.</li>
      ) : (
        rows.map((r, i) => {
          const sym = cleanSymbol(r.symbol)
          return (
            <li key={r.address} className="row-slide" style={{ ['--i' as string]: i }}>
              <Link to={`/token/${r.address}`} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 transition-[background-color,transform] duration-200 hover:-translate-y-px hover:bg-white/[0.04]">
                <TokenLogo address={r.address} symbol={sym} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-sm text-ink">${sym}</span>
                  <span className="block font-mono text-xs text-ink-3">
                    {r.decimalsKnown ? formatShort(r.amount, r.decimals) : r.amount.toString()} locked
                    {r.usd !== undefined ? <span className="sm:hidden"> · {compactUsd(r.usd)}</span> : null}
                  </span>
                </span>
                <span className="hidden text-right font-mono text-sm tabular-nums sm:block">
                  {r.usd !== undefined ? <Ticker value={r.usd} format={compactUsd} /> : <span className="text-ink-3" title="No DexScreener price">—</span>}
                </span>
                <span className="shrink-0 rounded-full border border-teal/30 bg-teal/[0.07] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-teal">
                  {r.nextUnlock ? `Unlocks ${formatDateShort(r.nextUnlock)}` : 'Claimable'}
                </span>
              </Link>
            </li>
          )
        })
      )}
    </ul>
  )
}

/** Framed app preview built only from live chain + DexScreener data. Nothing here is a sample. */
export function LivePreview() {
  const now = useNow(30_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const stats = useMemo(() => computeStats(views, all.total ?? views.length, now), [views, all.total, now])
  const held = useMemo(() => [...new Set(views.filter((v) => v.status === 'LOCKED' || v.status === 'CLAIMABLE').map((v) => v.token))], [views])
  const { map: dex, isLoading: dexLoading } = useDexMap(held)
  const totals = useMemo(() => lockedTotals(views, dex), [views, dex])
  const activity = useActivity()
  const loading = all.isLoading
  const usdKnown = totals.pricedTokens > 0
  const rows = totals.rows.slice(0, 5)

  // Animations start only when the frame is on screen. The tilt is mouse-only, max 4°, and off under reduced motion.
  const [frameRef, inView] = useInView<HTMLDivElement>()
  const tiltRef = useRef<HTMLDivElement>(null)
  const raf = useRef(0)
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || prefersReduced()) return
    const el = tiltRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      el.style.transform = `perspective(1600px) rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg)`
    })
  }
  const onLeave = () => {
    cancelAnimationFrame(raf.current)
    if (tiltRef.current) tiltRef.current.style.transform = ''
  }

  return (
    <section aria-labelledby="live-preview" className="container-x mt-16 md:mt-24">
      <div className="mb-6 max-w-2xl">
        <div className="label">Live from the chain</div>
        <h2 id="live-preview" className="mt-2 text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">What is locked on ElyLock right now</h2>
        <p className="mt-2 text-sm text-ink-2">Every figure below is read from the ElyLock contract and DexScreener prices in your browser. Nothing is sample data.</p>
      </div>

      <div ref={frameRef} className={inView ? 'is-in' : ''}>
        <div ref={tiltRef} onPointerMove={onMove} onPointerLeave={onLeave} className="sheen rounded-3xl p-px shadow-pop transition-transform duration-300 ease-out">
          <div className="overflow-hidden rounded-[23px] bg-card">
            <div className="flex items-center gap-3 border-b border-line bg-card-2 px-4 py-2.5">
              <span className="flex gap-1.5" aria-hidden><i className="h-2.5 w-2.5 rounded-full bg-white/10" /><i className="h-2.5 w-2.5 rounded-full bg-white/10" /><i className="h-2.5 w-2.5 rounded-full bg-white/10" /></span>
              <span className="mx-auto rounded-full border border-line px-4 py-0.5 font-mono text-[11px] text-ink-3">elylock.com/app</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] text-teal"><span className="live-dot h-1.5 w-1.5 rounded-full bg-teal" aria-hidden />LIVE</span>
            </div>

            <div className="grid md:grid-cols-[196px_minmax(0,1fr)]">
              <nav aria-label="Preview navigation" className="flex flex-wrap gap-1.5 border-b border-line p-3 md:flex-col md:flex-nowrap md:gap-1 md:border-b-0 md:border-r md:p-4">
                {SIDE.map((s) => {
                  const inner = (
                    <>
                      <Icon name={s.icon} size={16} />
                      {s.label}
                      {s.badge && <span className={`ml-1 rounded-md border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.12em] md:ml-auto ${s.badge === 'LIVE' ? 'border-teal/40 text-teal' : 'border-line-2 text-ink-3'}`}>{s.badge}</span>}
                    </>
                  )
                  const cls = `flex min-h-[40px] items-center gap-2 rounded-xl border-l-2 px-3 py-1.5 text-sm transition-colors duration-150 ${s.active ? 'border-cyan bg-white/[0.05] text-ink' : s.to ? 'border-transparent text-ink-2 hover:bg-white/[0.03] hover:text-ink' : 'border-transparent text-ink-3'}`
                  return s.to ? <Link key={s.label} to={s.to} className={cls}>{inner}</Link> : <div key={s.label} aria-disabled="true" className={cls}>{inner}</div>
                })}
              </nav>

              <div className="min-w-0 p-5 sm:p-7">
                <div className="min-h-[112px]">
                  {loading || (all.total !== undefined && held.length > 0 && dexLoading && !usdKnown) ? (
                    <div aria-busy="true"><div className="skeleton h-14 w-72 max-w-full" /><div className="skeleton mt-3 h-4 w-56" /></div>
                  ) : usdKnown ? (
                    <>
                      <h3 className="headline-glow text-[44px] leading-[1.05] sm:text-[64px]">
                        <span className="font-sans font-semibold tracking-tight"><Ticker value={totals.usd} format={(v) => compactUsd(v)} /></span>{' '}
                        <em className="shimmer-text font-serif font-medium italic">locked</em>
                      </h3>
                      <p className="mt-2 text-sm text-ink-2"><span className="tabular-nums text-ink"><Ticker value={all.total ?? 0} /></span> locks created · Elysium 99901</p>
                    </>
                  ) : (
                    <>
                      <h3 className="headline-glow text-[44px] leading-[1.05] sm:text-[64px]">
                        <span className="font-sans font-semibold tracking-tight"><Ticker value={stats.activeLocks} /></span>{' '}
                        <em className="shimmer-text font-serif font-medium italic">locks active</em>
                      </h3>
                      <p className="mt-2 text-sm text-ink-2">across {stats.uniqueTokens.toLocaleString('en-US')} tokens · <span className="tabular-nums text-ink"><Ticker value={all.total ?? 0} /></span> locks created · Elysium 99901 · USD value unavailable</p>
                    </>
                  )}
                </div>

                <div className="mt-6">
                  {activity.isError ? (
                    <p className="rounded-xl border border-line px-4 py-8 text-center text-sm text-ink-3">Couldn&apos;t read the activity logs from Elysium. Try again in a moment.</p>
                  ) : activity.isLoading || !activity.data ? (
                    <div className="skeleton h-[232px]" aria-busy="true" />
                  ) : (
                    <ActivityChart events={activity.data} now={now} />
                  )}
                </div>

                <div className="mt-8">
                  <div className="flex items-end justify-between">
                    <div className="label">{usdKnown ? 'Top locked tokens by value' : 'Locked tokens'}</div>
                    <Link to="/app/tokens" className="tap text-xs text-cyan hover:text-ink">All tokens →</Link>
                  </div>
                  <PreviewRows rows={rows} loading={loading} />
                  {usdKnown && <p className="mt-2 text-xs text-ink-3">Value = DexScreener spot price × locked amount, for {totals.pricedTokens} of {totals.heldTokens} locked tokens that have a price.</p>}
                </div>

                <div className="mt-8 flex flex-col items-center rounded-2xl border border-line bg-black/20 px-4 py-8 text-center">
                  <div className="font-sans text-[44px] font-semibold leading-none tracking-tight sm:text-[64px]">
                    {all.total === undefined ? <span className="skeleton inline-block h-12 w-32 align-middle" /> : <Ticker value={all.total} />}
                  </div>
                  <div className="label mt-3 text-[11px] tracking-[0.3em]">Locks created</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
