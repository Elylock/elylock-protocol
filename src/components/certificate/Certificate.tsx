import { forwardRef, useMemo } from 'react'
import QRCode from 'qrcode'
import { STATUS_META } from '../StatusBadge'
import { monogramColors, monogramText } from '../TokenLogo'
import { cleanLabel, cleanName, cleanSymbol } from '../../lib/sanitize'
import { formatDateShort, formatUtc, shortAddr } from '../../lib/format'
import { guilloche } from '../../lib/guilloche'
import { useCountUp } from '../../lib/motion'
import type { LockStatus } from '../../lib/status'

// One SVG is the single source of truth for the on-page certificate AND the downloaded PNG.
// All text goes through React text nodes / XMLSerializer (always escaped) and is sanitized again here.
// Artwork (guilloche, flourishes, seal, stamp) is original and procedurally drawn (src/lib/guilloche.ts).
// Entrance animations are CSS classes (ca-*) that the PNG exporter strips, so the export is always the final state.
// Grid: 560 x 748 (3:4). Type sizes are in grid units and render close to 1:1 at the on-screen width (~450-560 px).
export const CERT_W = 560
export const CERT_H = 748

export interface CertificateProps {
  variant: 'lock' | 'burn'
  lockId: bigint
  /** Full amount text, e.g. "27,811,170.582". Shown to 2 decimals; the full value is the tooltip. */
  amountText: string
  symbol: string
  tokenName?: string
  label?: string
  /** e.g. "2.78%" (empty when total supply is unknown) */
  pctText?: string
  status: LockStatus
  /** LOCKED with 3 days or less to go: the stamp reads UNLOCKS SOON (amber) */
  soon?: boolean
  unlockTime: number
  issuedAt?: number
  burnedAt?: number
  /** creation (or burn) transaction hash when known */
  txHash?: string
  owner: string
  lockContract: string
  token: string
  proofUrl: string
  /** data: URL of the token icon (embedded in the PNG) */
  tokenLogo?: string
  /** remote icon URL shown on screen while/if the data URL is not available */
  tokenLogoUrl?: string
  logoSrc?: string
  markSrc?: string
}

// Palette: deep ink ground, desaturated teal, restrained brass (like security printing). WCAG AA on the ground for all text.
const INK = '#e9f1f0'
const INK2 = '#a2b7b5'
const INK3 = '#7f9794'
const TEAL = '#5FB8AE'
const BRASS = '#C9A96E'
const EMBER = '#d8673a'
const AMBER = '#d9a441'
const LINE = 'rgba(255,255,255,0.12)'
const SERIF = "'Cormorant Garamond', Georgia, 'Times New Roman', serif"
const MONO = "'JetBrains Mono', ui-monospace, monospace"
const LINING = { fontVariantNumeric: 'lining-nums' } as const

const fmt2 = (n: number) => (n > 0 && n < 0.01 ? '<0.01' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }))

/** Rounded-rect path (clockwise from the top-left arc) so text can run along it. */
const rrPath = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`

function Qr({ text, x, y, size }: { text: string; x: number; y: number; size: number }) {
  const { d, n } = useMemo(() => {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' })
    const n = qr.modules.size
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { d, n }
  }, [text])
  const pad = 5
  const f = 7
  return (
    <g>
      <rect x={x - f} y={y - f} width={size + f * 2} height={size + f * 2} rx={2.5} fill="none" stroke={BRASS} strokeOpacity={0.55} strokeWidth={0.7} />
      <path d={`M${x - f} ${y + 6}V${y - f}H${x + 6}M${x + size - 6} ${y - f}H${x + size + f}V${y + 6}M${x + size + f} ${y + size - 6}V${y + size + f}H${x + size - 6}M${x + 6} ${y + size + f}H${x - f}V${y + size - 6}`} fill="none" stroke={BRASS} strokeWidth={1.4} />
      <rect x={x} y={y} width={size} height={size} rx={2} fill={INK} />
      <path d={d} fill="#0B1416" shapeRendering="crispEdges" transform={`translate(${x + pad} ${y + pad}) scale(${(size - pad * 2) / n})`} />
    </g>
  )
}

/** Embossed metallic seal (brass; ember-bronze for burns): scalloped edge, circular legend, castle mark. Original artwork. */
function Seal({ cx, cy, r = 40, burn }: { cx: number; cy: number; r?: number; burn: boolean }) {
  const edge = useMemo(() => {
    let s = ''
    for (let i = 0; i <= 160; i++) {
      const a = (i / 160) * Math.PI * 2
      const rr = r + 1.4 * Math.cos(a * 36)
      s += `${i ? 'L' : 'M'}${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)}`
    }
    return `${s}Z`
  }, [r])
  const arc = r - 11
  const dark = burn ? '#2e1308' : '#2a2012'
  const light = burn ? '#ffe2cc' : '#fff3d6'
  const legend = burn ? 'ELYLOCK · CERTIFIED BURN · ELYSIUM ·' : 'ELYLOCK · CERTIFIED LOCK · ELYSIUM ·'
  const castle = (
    <>
      <rect x={-8} y={-23} width={16} height={41} />
      <rect x={-8} y={-27} width={4} height={4} /><rect x={-2} y={-27} width={4} height={4} /><rect x={4} y={-27} width={4} height={4} />
      <rect x={-24} y={-11} width={11} height={29} />
      <rect x={-24} y={-15} width={3.4} height={4} /><rect x={-17.2} y={-15} width={3.4} height={4} />
      <rect x={13} y={-11} width={11} height={29} />
      <rect x={13} y={-15} width={3.4} height={4} /><rect x={19.8} y={-15} width={3.4} height={4} />
      <rect x={-26} y={18} width={52} height={3} />
    </>
  )
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <g className="ca-seal">
        <g filter="url(#ec-seal-sh)">
          <path d={edge} fill="url(#ec-metal)" stroke={dark} strokeOpacity={0.45} strokeWidth={0.6} />
        </g>
        <circle r={r - 4} fill="none" stroke={light} strokeOpacity={0.5} strokeWidth={0.6} />
        <circle r={r - 5} fill="none" stroke={dark} strokeOpacity={0.3} strokeWidth={0.5} />
        <circle r={r - 18} fill="url(#ec-metal-in)" filter="url(#ec-inner)" />
        <circle r={r - 18} fill="none" stroke={light} strokeOpacity={0.45} strokeWidth={0.6} />
        <path id="ec-seal-arc" fill="none" d={`M ${-arc} 0 a ${arc} ${arc} 0 1 1 ${arc * 2} 0 a ${arc} ${arc} 0 1 1 ${-arc * 2} 0`} />
        <text fontFamily={SERIF} fontWeight={700} fontSize={5.7} letterSpacing={1.15} fill={light} fillOpacity={0.55} transform="translate(0.4 0.45)">
          <textPath href="#ec-seal-arc">{legend}</textPath>
        </text>
        <text fontFamily={SERIF} fontWeight={700} fontSize={5.7} letterSpacing={1.15} fill={dark}>
          <textPath href="#ec-seal-arc">{legend}</textPath>
        </text>
        <g transform="translate(0 1.4) scale(0.4)">
          <g transform="translate(0.8 0.9)" fill={light} fillOpacity={0.55}>{castle}</g>
          <g fill={dark}>{castle}<path d="M-5 18V8.5a5 5 0 0 1 10 0V18z" fill={light} fillOpacity={0.85} /></g>
        </g>
      </g>
    </g>
  )
}

function Diamond({ x, y, s = 4, c = BRASS }: { x: number; y: number; s?: number; c?: string }) {
  return <path d={`M${x} ${y - s}l${s} ${s}-${s} ${s}-${s}-${s}z`} fill={c} />
}

/** Original corner flourish, drawn for the top-left and mirrored into the other three corners (brass line art). */
function Corner({ x, y, sx, sy }: { x: number; y: number; sx: number; sy: number }) {
  const k = 0.56
  return (
    <g transform={`translate(${x} ${y}) scale(${sx * k} ${sy * k})`} fill="none" stroke={BRASS} strokeLinecap="round">
      <path d="M0 78C0 34 34 0 78 0" strokeWidth={1.6} />
      <path d="M0 52C0 24 24 0 52 0" strokeWidth={0.9} strokeOpacity={0.8} />
      <path d="M13 13C13 34 23 44 40 40C32 34 31 24 40 13C29 14 21 9 13 13Z" strokeWidth={1} />
      <path d="M13 13C28 28 34 34 52 52" strokeWidth={0.8} strokeOpacity={0.7} />
      <circle cx={13} cy={13} r={3.2} fill={BRASS} stroke="none" />
      <circle cx={0} cy={86} r={1.8} fill={BRASS} stroke="none" /><circle cx={86} cy={0} r={1.8} fill={BRASS} stroke="none" />
    </g>
  )
}

/** The "$SYM" mark in the header: monogram (brass ring, muted gradient) underneath, token icon on top. */
function TokenMark({ cx, cy, r, symbol, logo }: { cx: number; cy: number; r: number; symbol: string; logo?: string }) {
  const c = monogramColors(symbol)
  return (
    <g>
      <defs>
        <radialGradient id="ec-mono" cx="0.3" cy="0.22" r="0.9">
          <stop offset="0" stopColor={c.bg2} /><stop offset="0.55" stopColor={c.bg} /><stop offset="1" stopColor={c.bgDark} />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill="url(#ec-mono)" stroke={BRASS} strokeWidth={1.1} />
      <text x={cx} y={cy + r * 0.12} textAnchor="middle" dominantBaseline="middle" fontFamily={MONO} fontWeight={600} fontSize={r * 0.72} fill={c.fg}>{monogramText(symbol)}</text>
      {logo ? (
        <>
          <clipPath id="ely-token-clip"><circle cx={cx} cy={cy} r={r} /></clipPath>
          <image href={logo} x={cx - r} y={cy - r} width={r * 2} height={r * 2} clipPath="url(#ely-token-clip)" preserveAspectRatio="xMidYMid slice" />
        </>
      ) : null}
      <circle cx={cx} cy={cy} r={r + 2.5} fill="none" stroke={BRASS} strokeOpacity={0.35} strokeWidth={0.6} />
    </g>
  )
}

export const Certificate = forwardRef<SVGSVGElement, CertificateProps>(function Certificate(p, ref) {
  const burn = p.variant === 'burn'
  const sym = cleanSymbol(p.symbol)
  const name = p.tokenName ? cleanName(p.tokenName) : ''
  const label = p.label ? cleanLabel(p.label) : ''
  const st = STATUS_META[p.status]
  const accent = burn ? EMBER : TEAL
  const idText = `#${p.lockId.toString().padStart(6, '0')}`
  const logoSrc = p.logoSrc ?? '/brand/logo-180.png'
  const g = guilloche()

  // Amount: 2 decimals max, counts up once on load; the exact value stays in the tooltip.
  const amount = p.amountText
  const numeric = /^[\d,]+(\.\d+)?$/.test(amount) ? Number(amount.replace(/,/g, '')) : NaN
  const countable = Number.isFinite(numeric) && numeric < 9e15
  const live = useCountUp(countable ? numeric : 0, { duration: 1500 })
  const finalAmount = countable ? fmt2(numeric) : amount
  const shownAmount = countable ? fmt2(live === numeric ? numeric : Math.round(live * 100) / 100) : amount
  const amountSize = Math.max(30, Math.min(52, Math.floor(440 / (0.5 * Math.max(finalAmount.length, 1)))))
  const symW = (sym.length + 1) * 11.8
  const date = formatUtc(p.unlockTime)
  const dateShort = formatDateShort(p.unlockTime).toUpperCase()

  let line1: string, line2: string
  if (burn) {
    line1 = 'has been permanently burned'
    line2 = 'via the ElyLock contract on Elysium'
  } else if (p.status === 'LOCKED') {
    line1 = 'is locked in the ElyLock contract on Elysium'
    line2 = `until ${date}`
  } else if (p.status === 'CLAIMABLE') {
    line1 = 'was locked in the ElyLock contract on Elysium'
    line2 = `and became claimable on ${date}`
  } else {
    line1 = 'was locked in the ElyLock contract on Elysium'
    line2 = 'and has been withdrawn by its owner'
  }

  let stamp1: string, stamp2: string
  if (burn) [stamp1, stamp2] = ['BURNED', 'PERMANENT']
  else if (p.status === 'LOCKED' && p.soon) [stamp1, stamp2] = ['UNLOCKS SOON', `ON ${dateShort}`]
  else if (p.status === 'LOCKED') [stamp1, stamp2] = ['LOCKED', `UNTIL ${dateShort}`]
  else if (p.status === 'CLAIMABLE') [stamp1, stamp2] = ['CLAIMABLE', `SINCE ${dateShort}`]
  else [stamp1, stamp2] = ['WITHDRAWN', 'BY OWNER']
  // muted ink-teal for LOCKED, warm amber for UNLOCKS SOON / CLAIMABLE, ember for BURNED
  const stampColor = burn ? EMBER : p.status === 'LOCKED' && p.soon ? AMBER : p.status === 'LOCKED' ? '#4f9d95' : p.status === 'CLAIMABLE' ? AMBER : st.hex

  const title = `Certificate of ${burn ? 'Burn' : 'Lock'} ${idText}: ${finalAmount} $${sym}${burn ? ' permanently burned' : ` ${p.status === 'LOCKED' ? 'locked until' : 'locked, unlock date'} ${date}`}`
  const issued = burn && p.burnedAt ? formatUtc(p.burnedAt) : p.issuedAt ? formatUtc(p.issuedAt) : 'on-chain'
  const cells: { k: string; v: string; full?: string; mono?: boolean; brass?: boolean }[] = [
    { k: 'No.', v: idText, brass: true },
    { k: burn ? 'Burned' : 'Issued', v: issued },
    { k: 'Owner', v: shortAddr(p.owner, 8, 6), full: p.owner, mono: true },
    { k: 'Lock contract', v: shortAddr(p.lockContract, 8, 6), full: p.lockContract, mono: true },
    { k: 'Token contract', v: shortAddr(p.token, 8, 6), full: p.token, mono: true },
    { k: 'Tx', v: p.txHash ? shortAddr(p.txHash, 8, 6) : 'on-chain', full: p.txHash, mono: !!p.txHash },
  ]

  const perimeter = Math.round(2 * (CERT_W - 42 + CERT_H - 42))
  const micro = 'ELYLOCK · VERIFIED ON-CHAIN · ELYSIUM 99901 · '.repeat(14)
  const ground = burn ? '#150e0b' : '#0B1416'
  const ground2 = burn ? '#1c1310' : '#0f1d20'

  const amountY = 196 + amountSize * 0.88
  const symY = amountY + 32
  const nameY = symY + 20
  const pctY = (name && name !== sym ? nameY : symY) + 22

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${CERT_W} ${CERT_H}`}
      role="img"
      aria-label={title}
      className="block h-auto w-full"
      style={{ aspectRatio: `${CERT_W} / ${CERT_H}` }}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id="ec-paper" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={ground} />
          <stop offset="0.55" stopColor={ground2} />
          <stop offset="1" stopColor={ground} />
        </linearGradient>
        <radialGradient id="ec-vig" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </radialGradient>
        <filter id="ec-noise" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.8  0 0 0 0 0.92  0 0 0 0 0.9  0 0 0 0.9 -0.32" />
        </filter>
        <radialGradient id="ec-metal" cx="0.35" cy="0.28" r="0.95">
          {burn ? (
            <>
              <stop offset="0" stopColor="#f0c4a0" /><stop offset="0.35" stopColor="#d8854f" /><stop offset="0.75" stopColor="#9a4a22" /><stop offset="1" stopColor="#4a2010" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#f0e0b8" /><stop offset="0.35" stopColor="#d6b97d" /><stop offset="0.75" stopColor="#a98a4f" /><stop offset="1" stopColor="#5c4721" />
            </>
          )}
        </radialGradient>
        <radialGradient id="ec-metal-in" cx="0.65" cy="0.75" r="0.95">
          {burn ? (
            <>
              <stop offset="0" stopColor="#d8854f" /><stop offset="1" stopColor="#7a3818" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#caa96b" /><stop offset="1" stopColor="#7a6030" />
            </>
          )}
        </radialGradient>
        <filter id="ec-seal-sh" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.55" />
        </filter>
        <filter id="ec-inner" x="-20%" y="-20%" width="140%" height="140%">
          <feComponentTransfer in="SourceAlpha"><feFuncA type="table" tableValues="1 0" /></feComponentTransfer>
          <feGaussianBlur stdDeviation="2" />
          <feOffset dx="0" dy="2" result="off" />
          <feFlood floodColor="#120d04" floodOpacity="0.8" />
          <feComposite in2="off" operator="in" />
          <feComposite in2="SourceAlpha" operator="in" result="sh" />
          <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="sh" /></feMerge>
        </filter>
        <filter id="ec-ink" x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="t" />
          <feDisplacementMap in="SourceGraphic" in2="t" scale="1.8" />
        </filter>
        <path id="ec-micro" d={rrPath(21, 21, CERT_W - 42, CERT_H - 42, 8)} fill="none" />
        <path id="ec-rose" d={g.rosette} />
        <g id="ec-wave">{g.waves.map((d, i) => <path key={i} d={d} />)}</g>
      </defs>

      {/* paper: ground, fibre noise, vignette */}
      <rect width={CERT_W} height={CERT_H} rx={18} fill="url(#ec-paper)" />
      <rect width={CERT_W} height={CERT_H} rx={18} filter="url(#ec-noise)" opacity={0.07} />

      {/* guilloche rosette + wave bands (original, procedural) */}
      <g className="ca-fade" fill="none" stroke={accent} strokeWidth={0.5} opacity={0.08}>
        <g transform="translate(280 318)">
          {Array.from({ length: g.copies }, (_, i) => <use key={i} href="#ec-rose" transform={`rotate(${(i * 180) / g.copies})`} />)}
          <path d={g.inner} strokeWidth={0.6} />
          <circle r={150} strokeWidth={0.7} /><circle r={155} strokeWidth={0.4} />
        </g>
        <use href="#ec-wave" transform="translate(-120 112)" />
        <use href="#ec-wave" transform="translate(-120 628)" />
      </g>
      <rect width={CERT_W} height={CERT_H} rx={18} fill="url(#ec-vig)" />

      {/* double fine-line frame (draws in) + microtext border */}
      <rect className="ca-draw" pathLength={1} x={9} y={9} width={CERT_W - 18} height={CERT_H - 18} rx={14} fill="none" stroke={LINE} strokeWidth={1} />
      <rect className="ca-draw" pathLength={1} x={13} y={13} width={CERT_W - 26} height={CERT_H - 26} rx={11} fill="none" stroke={BRASS} strokeOpacity={0.6} strokeWidth={0.7} />
      <text className="ca-fade" fontFamily={MONO} fontSize={4.1} fill={BRASS} fillOpacity={0.7} dominantBaseline="middle">
        <textPath href="#ec-micro" textLength={perimeter} lengthAdjust="spacing">{micro}</textPath>
      </text>
      <rect className="ca-draw" pathLength={1} x={29} y={29} width={CERT_W - 58} height={CERT_H - 58} rx={5} fill="none" stroke={BRASS} strokeOpacity={0.5} strokeWidth={0.7} />
      <g className="ca-fade">
        <Corner x={35} y={35} sx={1} sy={1} />
        <Corner x={CERT_W - 35} y={35} sx={-1} sy={1} />
        <Corner x={35} y={CERT_H - 35} sx={1} sy={-1} />
        <Corner x={CERT_W - 35} y={CERT_H - 35} sx={-1} sy={-1} />
        <Diamond x={CERT_W / 2} y={29} s={3.4} /><Diamond x={CERT_W / 2} y={CERT_H - 29} s={3.4} />
      </g>

      <g className="ca-rise" style={LINING}>
        {/* co-branded header: ElyLock × $SYMBOL */}
        <image href={logoSrc} x={50} y={46} width={30} height={30} />
        <text x={88} y={67} fontFamily={SERIF} fontWeight={700} fontSize={16} letterSpacing={4.5} fill={INK}>ELYLOCK</text>
        <TokenMark cx={CERT_W - 50 - symW - 25} cy={62} r={14} symbol={sym} logo={p.tokenLogo ?? p.tokenLogoUrl} />
        <text x={(196 + (CERT_W - 50 - symW - 25 - 18)) / 2} y={67} textAnchor="middle" fontFamily={SERIF} fontSize={17} fill={INK3}>×</text>
        <text x={CERT_W - 50} y={68} textAnchor="end" fontFamily={SERIF} fontWeight={700} fontSize={18} letterSpacing={1} fill={INK}>{`$${sym}`}</text>

        <path d={`M50 94H${CERT_W / 2 - 10}M${CERT_W / 2 + 10} 94H${CERT_W - 50}`} stroke={LINE} />
        <Diamond x={CERT_W / 2} y={94} s={3.6} />

        {/* title */}
        <text x={CERT_W / 2} y={136} textAnchor="middle" fontFamily={SERIF} fontWeight={600} fontSize={22} letterSpacing={6.2} fill={INK}>{`CERTIFICATE OF ${burn ? 'BURN' : 'LOCK'}`}</text>
        <text x={CERT_W / 2} y={156} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={10.2} letterSpacing={2.8} fill={BRASS}>{`No. ${idText} · ELYSIUM · CHAIN 99901`}</text>

        {/* body */}
        <text x={CERT_W / 2} y={194} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={500} fontSize={16} fill={INK2}>This certifies that</text>
        <text x={CERT_W / 2} y={amountY} textAnchor="middle" fontFamily={SERIF} fontWeight={600} fontSize={amountSize} fill={INK} data-final={finalAmount}>
          {amount !== finalAmount ? <title>{amount}</title> : null}
          {shownAmount}
        </text>
        <text x={CERT_W / 2} y={symY} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={22} letterSpacing={3} fill={accent}>{`$${sym}`}</text>
        {name && name !== sym ? <text x={CERT_W / 2} y={nameY} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={13} fill={INK3}>{name}</text> : null}
        {p.pctText ? (
          <text x={CERT_W / 2} y={pctY} textAnchor="middle" fontFamily={SERIF} fontWeight={600} fontSize={13.5} letterSpacing={1.2} fill={burn ? EMBER : TEAL}>{`${p.pctText} of total supply`}</text>
        ) : null}
        <text x={CERT_W / 2} y={362} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={500} fontSize={16} fill={INK2}>{line1}</text>
        <text x={CERT_W / 2} y={391} textAnchor="middle" fontFamily={SERIF} fontWeight={600} fontSize={burn ? 20 : 22} fill={INK}>{line2}</text>
        {label ? <text x={CERT_W / 2} y={414} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={14} fill={INK2}>{`“${label}”`}</text> : null}
        {burn ? <text x={50} y={436} textAnchor="start" fontFamily={MONO} fontSize={8} fill={INK3}>Sent to 0x…dEaD · cannot be recovered</text> : null}

        {/* facts: two columns, hairlines */}
        <g stroke={LINE} strokeWidth={0.8}>
          <path d={`M50 470H${CERT_W - 50}M50 506H${CERT_W - 50}M50 542H${CERT_W - 50}M50 578H${CERT_W - 50}`} />
          <path d={`M${CERT_W / 2} 476V572`} />
        </g>
        {cells.map((c, i) => {
          const x = i % 2 === 0 ? 50 : CERT_W / 2 + 22
          const y = 470 + Math.floor(i / 2) * 36
          return (
            <g key={c.k}>
              <text x={x} y={y + 14} fontFamily={SERIF} fontWeight={700} fontSize={10} letterSpacing={2.4} fill={INK3}>{c.k.toUpperCase()}</text>
              <text x={x} y={y + 29} fontFamily={c.mono ? MONO : SERIF} fontWeight={c.mono ? 400 : 600} fontSize={c.mono ? 10.9 : 15.5} fill={c.brass ? BRASS : INK}>
                {c.full ? <title>{c.full}</title> : null}
                {c.v}
              </text>
            </g>
          )
        })}

        {/* signature line */}
        <g>
          <path d="M190 652C200 632 207 672 218 642S236 632 243 652C248 666 258 640 269 646S288 656 297 634" fill="none" stroke={BRASS} strokeWidth={1.1} strokeLinecap="round" />
          <path d="M166 668H328" stroke={LINE} strokeWidth={0.8} />
          <text x={247} y={682} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={7.8} letterSpacing={1.7} fill={INK3}>ISSUED BY ELYLOCK PROTOCOL</text>
        </g>

        <Qr text={p.proofUrl} x={386} y={600} size={76} />
        <text x={424} y={697} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={7.6} letterSpacing={1.6} fill={INK3}>SCAN TO VERIFY ON-CHAIN</text>
      </g>

      <Seal cx={110} cy={640} burn={burn} />

      {/* ink stamp (presses in) */}
      <g transform={`translate(${CERT_W - 124} 436) rotate(-8)`}>
        <g className="ca-stamp" filter="url(#ec-ink)" opacity={0.85} style={LINING}>
          <rect x={-80} y={-27} width={160} height={54} rx={5} fill={ground} fillOpacity={0.5} stroke={stampColor} strokeWidth={2.4} />
          <rect x={-75} y={-22} width={150} height={44} rx={2.5} fill="none" stroke={stampColor} strokeWidth={0.8} strokeOpacity={0.7} />
          <text y={5} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={stamp1.length > 9 ? 17 : 22} letterSpacing={stamp1.length > 9 ? 3 : 4} fill={stampColor}>{stamp1}</text>
          <text y={18} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={8.5} letterSpacing={2.4} fill={stampColor}>{stamp2}</text>
        </g>
      </g>
    </svg>
  )
})
