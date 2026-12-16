import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'viem'
import { Icon } from '../icons/Icon'
import { TokenLogo } from '../TokenLogo'
import { useDexToken } from '../../hooks/useDex'
import { useAllLocks, useIssuedTimes, useTokenMetas } from '../../hooks/useExplorerData'
import { useHypePrice } from '../../hooks/useHeaderData'
import { useProtocolStats } from '../../hooks/useGetLock'
import { explorerAddress } from '../../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS } from '../../contract/config'
import { FEATURED_LOCK_ID } from '../../config/constants'
import { toViews, type LockView } from '../../lib/explorerModel'
import { formatDateShort, formatDuration, formatShort } from '../../lib/format'
import { prefersReduced } from '../../lib/motion'
import { cleanSymbol } from '../../lib/sanitize'
import { guilloche } from '../../lib/guilloche'
import { useNow } from '../../lib/useNow'

const SOON = 3 * 86400
const ROTATE_MS = 4500

function stampOf(l: LockView, now: number): { label: string; cls: string } {
  if (l.status === 'BURNED') return { label: 'Burned', cls: 'border-ember/80 text-ember' }
  if (l.status === 'UNLOCKED') return { label: 'Withdrawn', cls: 'border-ink-3/70 text-ink-2' }
  if (l.status === 'CLAIMABLE') return { label: 'Claimable', cls: 'border-amber/80 text-amber' }
  if (l.unlockTime - now <= SOON) return { label: 'Unlocks soon', cls: 'border-amber/80 text-amber' }
  return { label: 'Locked', cls: 'border-[#4f9d95] text-cyan' }
}

const leftText = (l: LockView, now: number) =>
  l.status === 'BURNED' ? 'Permanent' : l.status === 'UNLOCKED' ? 'Settled' : l.unlockTime <= now ? 'Claimable now' : `${formatDuration(l.unlockTime - now).split(' ').slice(0, 2).join(' ')} left`

/** Shared SVG defs for every mini certificate (gradients, paper noise, guilloche rosette). Rendered once per carousel. */
function MiniDefs() {
  const g = guilloche()
  return (
    <svg width="0" height="0" aria-hidden className="absolute">
      <defs>
        <linearGradient id="mc-brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0e0b8" /><stop offset="0.45" stopColor="#c9a96e" /><stop offset="1" stopColor="#8a6d3b" />
        </linearGradient>
        <radialGradient id="mc-seal" cx="0.35" cy="0.28" r="0.95">
          <stop offset="0" stopColor="#f0e0b8" /><stop offset="0.4" stopColor="#d6b97d" /><stop offset="0.8" stopColor="#a98a4f" /><stop offset="1" stopColor="#5c4721" />
        </radialGradient>
        <radialGradient id="mc-seal-burn" cx="0.35" cy="0.28" r="0.95">
          <stop offset="0" stopColor="#f0c4a0" /><stop offset="0.4" stopColor="#d8854f" /><stop offset="0.8" stopColor="#9a4a22" /><stop offset="1" stopColor="#4a2010" />
        </radialGradient>
        <filter id="mc-noise" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="5" stitchTiles="stitch" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.8  0 0 0 0 0.92  0 0 0 0 0.9  0 0 0 0.9 -0.32" />
        </filter>
        <filter id="ec-ink-mini" x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="3" result="t" />
          <feDisplacementMap in="SourceGraphic" in2="t" scale="1.3" />
        </filter>
        <path id="mc-rose" d={g.rosette} />
      </defs>
    </svg>
  )
}

/** Brass corner flourish (original, simplified from the full certificate). Flip with the transform classes. */
function MiniCorner({ className = '' }: { className?: string }) {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden className={`pointer-events-none absolute ${className}`} stroke="#C9A96E" strokeLinecap="round">
      <path d="M0.8 28C0.8 12 12 0.8 28 0.8" strokeWidth="1.2" />
      <path d="M0.8 19C0.8 8.5 8.5 0.8 19 0.8" strokeWidth="0.7" strokeOpacity="0.7" />
      <circle cx="5" cy="5" r="1.6" fill="#C9A96E" stroke="none" />
    </svg>
  )
}

/** Tiny brass seal with the castle mark (ember-bronze for burns). */
function MiniSeal({ burn }: { burn: boolean }) {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden className="shrink-0 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.6)]">
      <circle cx="15" cy="15" r="13.5" fill={burn ? 'url(#mc-seal-burn)' : 'url(#mc-seal)'} stroke="#2a2012" strokeOpacity="0.4" strokeWidth="0.6" />
      <circle cx="15" cy="15" r="11" fill="none" stroke="#fff3d6" strokeOpacity="0.5" strokeWidth="0.5" />
      <g fill={burn ? '#2e1308' : '#2a2012'} transform="translate(15 16) scale(0.27)">
        <rect x={-8} y={-23} width={16} height={41} />
        <rect x={-8} y={-27} width={4} height={4} /><rect x={-2} y={-27} width={4} height={4} /><rect x={4} y={-27} width={4} height={4} />
        <rect x={-24} y={-11} width={11} height={29} /><rect x={13} y={-11} width={11} height={29} />
        <rect x={-26} y={18} width={52} height={3} />
      </g>
    </svg>
  )
}

/**
 * Mini certificate for a real lock: a small version of the full certificate (brass double frame, corner flourishes,
 * faint guilloche and paper noise, serif type, ink stamp, brass seal). Links to the live proof page.
 * The stamp has its own row, so it never overlaps text.
 */
function MiniCert({ l, now, issued, active }: { l: LockView; now: number; issued?: number; active: boolean }) {
  const sym = cleanSymbol(l.meta.symbol)
  const st = stampOf(l, now)
  const pct = l.status === 'BURNED' ? 100 : issued && l.unlockTime > issued ? Math.min(100, Math.max(0, ((now - issued) / (l.unlockTime - issued)) * 100)) : undefined
  const burn = l.status === 'BURNED'
  const accent = burn ? '#d8673a' : '#5FB8AE'
  return (
    <Link
      to={`/proof/${l.id}`}
      tabIndex={active ? 0 : -1}
      className={`mc relative block overflow-hidden rounded-[22px] border p-5 shadow-[0_22px_44px_-22px_rgba(0,0,0,0.85)] sm:p-6 ${burn ? 'border-brass/35 bg-gradient-to-br from-[#1c1310] to-[#140d0a]' : 'border-brass/35 bg-gradient-to-br from-[#142629] to-[#0f1b1e]'}`}
    >
      {/* paper noise + faint guilloche (about 5%) */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"><rect width="100%" height="100%" filter="url(#mc-noise)" /></svg>
      <svg aria-hidden viewBox="-190 -190 380 380" className="pointer-events-none absolute left-1/2 top-1/2 h-[120%] w-[120%] -translate-x-1/2 -translate-y-1/2 opacity-[0.05]" fill="none" stroke={accent} strokeWidth={0.7}>
        {[0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165].map((a) => <use key={a} href="#mc-rose" transform={`rotate(${a})`} />)}
      </svg>
      {/* thin brass double frame + corner flourishes */}
      <span aria-hidden className="pointer-events-none absolute inset-[6px] rounded-[17px] border border-brass/30" />
      <MiniCorner className="left-[9px] top-[9px]" />
      <MiniCorner className="right-[9px] top-[9px] -scale-x-100" />
      <MiniCorner className="bottom-[9px] left-[9px] -scale-y-100" />
      <MiniCorner className="bottom-[9px] right-[9px] -scale-100" />

      {/* header: brass padlock logo + title, certificate number */}
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <img src="/brand/logo-64.png" alt="" width={22} height={22} className="brass-tint h-[22px] w-[22px] shrink-0 rounded-md" />
          <span className="truncate font-serif text-[12px] font-bold tracking-[0.22em] text-ink sm:text-[13.5px]">CERTIFICATE OF {burn ? 'BURN' : 'LOCK'}</span>
        </div>
        <span className="shrink-0 font-mono text-[10.5px] text-brass">No. #{l.id.toString().padStart(6, '0')}</span>
      </div>
      <div className="relative mt-2 flex h-9 items-center justify-between">
        <span className="font-serif text-[10px] font-bold tracking-[0.26em] text-ink-3">ELYSIUM · CHAIN 99901</span>
        <span className={`-rotate-3 rounded-[5px] border-2 px-2.5 py-0.5 font-serif text-[12.5px] font-bold uppercase tracking-[0.18em] opacity-90 ${st.cls}`} style={{ filter: 'url(#ec-ink-mini)' }}>{st.label}</span>
      </div>

      {/* token (real logo, brass ring), amount, symbol */}
      <div className="relative mt-3 flex items-center gap-4">
        <TokenLogo address={l.token} symbol={sym} size={56} className="ring-1 ring-brass/70 ring-offset-2 ring-offset-[#101c1f]" />
        <div className="min-w-0">
          <div className="truncate font-serif text-[36px] font-semibold leading-none text-ink sm:text-[40px]">
            {l.meta.decimalsKnown ? formatShort(l.amount, l.meta.decimals) : '—'}
          </div>
          <div className="mt-1 truncate font-serif text-xl font-semibold tracking-[0.16em]" style={{ color: accent }}>${sym}</div>
        </div>
      </div>
      <div className="relative mt-4 font-serif text-[17px] italic text-ink-2">
        {burn ? 'permanently burned' : l.status === 'UNLOCKED' ? 'withdrawn by its owner' : <>locked until <span className="not-italic font-semibold text-ink">{formatDateShort(l.unlockTime)}</span></>}
      </div>

      {/* bottom: progress, time left, seal */}
      <div className="relative mt-4">
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full rounded-full" style={{ width: `${pct ?? 0}%`, background: burn ? '#d8673a' : l.unlockTime - now <= SOON ? '#d9a441' : 'linear-gradient(90deg,#4f9d95,#5FB8AE)' }} />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-ink-3">
          <span>{pct === undefined ? '' : `${Math.round(pct)}% elapsed`}</span>
          <span className="flex items-center gap-2 text-ink-2">{leftText(l, now)}<MiniSeal burn={burn} /></span>
        </div>
      </div>

      {/* brass shimmer sweep, replayed each time this card becomes the front card */}
      {active && <span key={String(l.id)} aria-hidden className="mc-sheen" />}
    </Link>
  )
}

/** Resting pose of a card at depth `pos` in the deck: back cards are offset, rotated and shrunk. */
function deckPose(pos: number) {
  const x = pos === 1 ? 16 : pos === 2 ? -12 : 0
  const y = pos * 17
  const r = pos === 1 ? 2.3 : pos === 2 ? -2.6 : 0
  const s = 1 - pos * 0.05
  return { transform: `translate3d(${x}px, ${y}px, ${-pos * 20}px) rotate(${r}deg) scale(${s})`, opacity: pos === 0 ? 1 : pos === 1 ? 0.86 : pos === 2 ? 0.6 : 0 }
}

/** Stacked deck of the newest real locks. Auto-rotates every 4.5 s (flip-slide), pauses on hover/focus/hidden tab, swipe + dots. Reduced motion: crossfade only. */
export function HeroCarousel() {
  const now = useNow(60_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const items = useMemo(() => {
    const sorted = [...views].sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 5)
    if (FEATURED_LOCK_ID !== null) {
      const f = views.find((v) => v.id === BigInt(FEATURED_LOCK_ID as number))
      if (f) return [f, ...sorted.filter((v) => v.id !== f.id)].slice(0, 5)
    }
    return sorted
  }, [views])
  const issued = useIssuedTimes(useMemo(() => items.map((i) => i.id), [items]))
  const [i, setI] = useState(0)
  const [leaving, setLeaving] = useState<number | null>(null)
  const start = useRef<number | null>(null)
  const deck = useRef<HTMLDivElement>(null)
  // hover / keyboard focus pause the rotation; kept in refs so toggling them never restarts or kills the timer
  const hold = useRef({ hover: false, focus: false })
  const [reduced, setReduced] = useState(prefersReduced)
  const n = items.length
  const cur0 = useRef(0)
  cur0.current = i
  const dex = useDexToken(items[0]?.token)

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  /** Move to `next`; the card leaving the front plays a flip-slide out (not under reduced motion). */
  const go = (next: number) => {
    if (n < 2) return
    const from = cur0.current
    setI(next)
    if (!prefersReduced()) {
      setLeaving(from)
      window.setTimeout(() => setLeaving((l) => (l === from ? null : l)), 460)
    }
  }

  // One self-rescheduling timer that starts on mount. Each tick advances unless the pointer/focus is on the carousel
  // or the tab is hidden; either way the next tick is always scheduled, so it resumes by itself. Also runs under
  // reduced motion (only the transition differs: a plain crossfade).
  useEffect(() => {
    if (n < 2) return
    let t = 0
    const tick = () => {
      if (!document.hidden && !hold.current.hover && !hold.current.focus) go((cur0.current + 1) % n)
      t = window.setTimeout(tick, ROTATE_MS)
    }
    t = window.setTimeout(tick, ROTATE_MS)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n])

  if (all.isLoading) return <div className="skeleton mx-auto h-[330px] w-full max-w-[460px] rounded-3xl" aria-busy="true" />
  if (n === 0) {
    return (
      <div className="mx-auto flex h-[330px] w-full max-w-[460px] flex-col items-center justify-center rounded-3xl border border-line-2 px-6 text-center">
        <Icon name="lock" size={28} className="text-cyan" />
        <p className="mt-3 text-ink-2">The first certificate will appear here.</p>
        <Link to="/app/create" className="btn-primary mt-4">Lock a token</Link>
      </div>
    )
  }
  const cur = items[i % n]
  return (
    <div
      className="relative mx-auto w-full max-w-[460px] pb-10 pt-4"
      role="region"
      aria-roledescription="carousel"
      aria-label="Latest lock certificates"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') hold.current.hover = true
      }}
      onPointerLeave={() => {
        hold.current.hover = false
        if (deck.current) deck.current.style.transform = ''
      }}
      onPointerMove={(e) => {
        // subtle mouse tilt, max 4 degrees; mouse only, never under reduced motion
        if (e.pointerType !== 'mouse' || reduced || !deck.current) return
        const r = e.currentTarget.getBoundingClientRect()
        const px = (e.clientX - r.left) / r.width - 0.5
        const py = (e.clientY - r.top) / r.height - 0.5
        deck.current.style.transform = `rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg)`
      }}
      onFocus={(e) => {
        if ((e.target as HTMLElement).matches?.(':focus-visible')) hold.current.focus = true
      }}
      onBlur={() => {
        hold.current.focus = false
      }}
      onPointerDown={(e) => (start.current = e.clientX)}
      onPointerUp={(e) => {
        if (start.current !== null && n > 1) {
          const dx = e.clientX - start.current
          if (Math.abs(dx) > 40) go((i + (dx < 0 ? 1 : -1) + n) % n)
        }
        start.current = null
      }}
      style={{ touchAction: 'pan-y' }}
    >
      <MiniDefs />
      <div style={{ perspective: 1300 }}>
        <div ref={deck} className="relative transition-transform duration-300 ease-out" style={{ height: 352, transformStyle: 'preserve-3d' }}>
          {items.map((l, idx) => {
            const pos = (idx - i + n) % n
            const out = !reduced && leaving === idx && pos !== 0
            return (
              <div
                key={l.id.toString()}
                aria-hidden={pos !== 0}
                className={`absolute inset-x-0 top-0 ${reduced ? 'transition-opacity duration-500 ease-in-out' : 'transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(.22,1,.36,1)]'}`}
                style={
                  reduced
                    ? { opacity: pos === 0 ? 1 : 0, zIndex: 10 - pos, pointerEvents: pos === 0 ? 'auto' : 'none' }
                    : out
                      ? { transform: 'translate3d(-90px, -8px, 40px) rotateY(-26deg) rotate(-5deg)', opacity: 0, zIndex: 11 }
                      : { ...deckPose(pos), zIndex: 10 - pos, pointerEvents: pos === 0 ? 'auto' : 'none' }
                }
                data-active={pos === 0}
              >
                <MiniCert l={l} now={now} issued={issued.data?.get(l.id.toString())} active={pos === 0} />
              </div>
            )
          })}
        </div>
      </div>

      <span className="chip-pulse float-chip absolute -left-2 top-0 z-20 hidden items-center gap-2 rounded-full border border-brass/40 bg-card px-3 py-1.5 font-mono text-[11px] text-brass shadow-pop sm:inline-flex">
        <Icon name="shield" size={13} /> Not upgradeable
      </span>
      {cur.status === 'LOCKED' && (
        <span className="absolute -right-2 bottom-12 z-20 hidden items-center gap-2 rounded-full border border-line-2 bg-card px-3 py-1.5 font-mono text-[11px] text-ink shadow-pop sm:inline-flex float-chip" style={{ animationDelay: '-2s' }}>
          <Icon name="clock" size={13} className="text-cyan" /> Unlocks in {formatDuration(cur.unlockTime - now).split(' ').slice(0, 2).join(' ')}
        </span>
      )}

      {n > 1 && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1">
          {items.map((l, idx) => (
            <button key={l.id.toString()} type="button" aria-label={`Show certificate ${l.id}`} aria-current={idx === i} onClick={() => go(idx)} className="grid h-8 w-6 place-items-center">
              <span className={`h-1.5 rounded-full transition-all duration-300 ${idx === i ? 'w-5 bg-brass' : 'w-1.5 bg-white/20'}`} />
            </button>
          ))}
        </div>
      )}
      {dex.data?.priceUsd === undefined ? null : <span className="sr-only">Prices from DexScreener</span>}
    </div>
  )
}

/** Real locked and burned tokens, looping. Pauses on hover or focus, edge-faded, static when reduced motion is on. */
export function TokenMarquee() {
  const now = useNow(60_000)
  const all = useAllLocks()
  const addrs = useMemo(() => all.records.map((r) => r.token), [all.records])
  const { metas } = useTokenMetas(addrs)
  const views = useMemo(() => toViews(all.records, metas, now), [all.records, metas, now])
  const items = useMemo(() => {
    const m = new Map<string, { address: string; symbol: string; kind: string }>()
    for (const v of [...views].sort((a, b) => (a.id < b.id ? 1 : -1))) {
      const k = `${v.token.toLowerCase()}-${v.burned ? 'b' : 'l'}`
      if (v.status === 'UNLOCKED' || m.has(k)) continue
      m.set(k, { address: v.token, symbol: cleanSymbol(v.meta.symbol), kind: v.burned ? 'burned' : 'locked' })
    }
    return [...m.values()]
  }, [views])
  if (items.length === 0) return null
  const reps = Math.max(2, Math.ceil(8 / items.length))
  const row = Array.from({ length: reps }, () => items).flat()
  return (
    <section aria-label="Tokens locked and burned on ElyLock" className="relative mt-10 overflow-hidden border-y border-line py-4 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <div className="marquee">
        {[0, 1].map((dup) => (
          <ul key={dup} className="flex shrink-0 items-center gap-3 pr-3" aria-hidden={dup === 1}>
            {row.map((t, idx) => (
              <li key={idx}>
                <Link to={`/token/${t.address}`} tabIndex={dup === 1 ? -1 : 0} className="flex items-center gap-2.5 whitespace-nowrap rounded-full border border-line px-3.5 py-2 transition-colors duration-150 hover:border-cyan/40">
                  <TokenLogo address={t.address} symbol={t.symbol} size={26} />
                  <span className="font-mono text-sm text-ink">${t.symbol}</span>
                  <span className={`font-mono text-[11px] ${t.kind === 'burned' ? 'text-ember' : 'text-ink-3'}`}>{t.kind}</span>
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  )
}

/** Live fee + guarantees. Only claims that are true for the deployed contract. */
export function PriceCard() {
  const { lockFee } = useProtocolStats()
  const { data: hype } = useHypePrice()
  const fee = lockFee === undefined ? undefined : Number(formatEther(lockFee))
  return (
    <div className="card h-full p-6">
      <div className="label">Price per lock</div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="font-sans text-5xl font-semibold tracking-tight tabular-nums">{fee === undefined ? <span className="skeleton inline-block h-12 w-24 align-middle" /> : fee}</span>
        <span className="font-mono text-sm text-ink-2">HYPE</span>
      </div>
      <p className="mt-1 text-sm text-ink-3">
        {fee !== undefined && hype ? `≈ $${(fee * hype).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} at the current HYPE price` : 'Flat fee per lock, read live from the contract'}
      </p>
      <ul className="mt-5 space-y-2.5 text-sm text-ink-2">
        {[
          'No admin key over locked funds',
          'Only the lock owner can withdraw, after the date',
          'Not upgradeable: a plain contract, no proxy',
          'Verified source, full match on the explorer',
        ].map((g) => (
          <li key={g} className="flex items-start gap-2.5"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-teal" /> {g}</li>
        ))}
      </ul>
      <Link to="/security" className="tap mt-6 inline-flex items-center gap-1 text-sm font-medium text-cyan transition-colors duration-150 hover:text-ink">Fees &amp; security <Icon name="chevron" size={16} /></Link>
    </div>
  )
}

/** Trust row: only claims that are verifiably true for ElyLock (no audit, listing or scanner badge exists). */
export function TrustBadges() {
  const items: { icon: 'shield' | 'check' | 'link'; text: string; href?: string }[] = [
    { icon: 'shield', text: 'Verified source', href: `${explorerAddress(ELYLOCK_CONTRACT_ADDRESS)}?tab=contract` },
    { icon: 'check', text: 'No admin over locked funds' },
    { icon: 'link', text: 'Every certificate verifiable on-chain' },
  ]
  return (
    <ul className="flex flex-wrap items-center gap-2">
      {items.map((t) => {
        const inner = <><Icon name={t.icon} size={14} className="text-teal" /> {t.text}</>
        const cls = 'inline-flex min-h-[36px] items-center gap-2 rounded-full border border-line px-3.5 text-[13px] text-ink-2'
        return <li key={t.text}>{t.href ? <a href={t.href} target="_blank" rel="noopener noreferrer" className={`${cls} transition-colors duration-150 hover:border-teal/40 hover:text-ink`}>{inner}</a> : <span className={cls}>{inner}</span>}</li>
      })}
    </ul>
  )
}
