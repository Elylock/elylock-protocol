// X / Open Graph card (1200 x 630). Pure and dependency-free: returns a satori element tree.
// Used by scripts/og-prerender.mjs (build-time cards), and src/og/runtimeRender.ts (runtime, off by default).
// Rules: ink ground, one teal accent, brass only as a small detail, one hero number,
// at most four facts, no contract or wallet addresses, nothing important outside the centre safe area.

export const OG_W = 1200
export const OG_H = 630

export type OgStatus = 'LOCKED' | 'CLAIMABLE' | 'UNLOCKED' | 'BURNED'

export interface OgLock {
  kind: 'lock'
  lockId: string
  symbol: string
  /** formatted, max 2 decimals, e.g. "29,766,938.56" */
  amount: string
  /** e.g. "2.98%" or "" when unknown */
  pct: string
  status: OgStatus
  /** e.g. "Dec 7, 2026" (UTC) */
  unlockDate: string
  /** data: URL of the token logo (png/jpeg/gif) when available */
  logo?: string
  /** data: URL of the real ElyLock logo (public/brand/logo-180.png), the same artwork as the site header */
  brand?: string
}
export interface OgDefault {
  kind: 'default'
  brand?: string
}
export type OgData = OgLock | OgDefault

const INK = '#0B1416'
const TEAL = '#5FB8AE'
const BRASS = '#C9A96E'
const T1 = '#e9f1f0'
const T2 = '#a2b7b5'
const T3 = '#7f9794'
const AMBER = '#d9a441'

const SANS = 'Geist'
const MONO = 'Geist Mono'

type Style = Record<string, string | number>
interface El {
  type: string
  props: { style?: Style; children?: El | string | (El | string | null | false)[] | null; [k: string]: unknown }
}
const h = (type: string, style: Style, children?: El['props']['children'], extra: Record<string, unknown> = {}): El => ({ type, props: { style, children, ...extra } })
const div = (style: Style, children?: El['props']['children']) => h('div', { display: 'flex', ...style }, children)
const img = (src: string, style: Style) => h('img', style, undefined, { src })

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin)
}
const svgUri = (svg: string) => `data:image/svg+xml;base64,${b64(svg)}`

/** Fine film grain, very low contrast. */
const GRAIN = svgUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 -0.4"/></filter><rect width="300" height="300" filter="url(#n)"/></svg>`,
)

/** Thin concentric circles (own geometry), used as the abstract motif. */
const ringsSvg = (stroke: string, size: number, count: number, opacity: number) => {
  let c = ''
  for (let i = 1; i <= count; i++) c += `<circle cx="${size / 2}" cy="${size / 2}" r="${(size / 2 / count) * i - 1}" opacity="${(opacity * (0.35 + (0.65 * (count - i)) / count)).toFixed(3)}"/>`
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke="${stroke}" stroke-width="1.5">${c}</svg>`)
}

const clean = (s: string, max: number) => Array.from(s.replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩]/g, '')).slice(0, max).join('')

function amountSize(amount: string, maxPx: number, widthPx: number) {
  const per = 0.585 // Geist Bold digit advance ~0.585 em with tight tracking
  return Math.max(64, Math.min(maxPx, Math.floor(widthPx / (per * Math.max(amount.length, 1)))))
}

function statusInfo(d: OgLock): { badge: string; line: string; color: string; bg: string } {
  switch (d.status) {
    case 'BURNED':
      return { badge: 'BURNED', line: 'Permanently burned', color: BRASS, bg: 'rgba(201,169,110,0.12)' }
    case 'UNLOCKED':
      return { badge: 'UNLOCKED', line: 'Withdrawn by its owner', color: T2, bg: 'rgba(162,183,181,0.12)' }
    case 'CLAIMABLE':
      return { badge: 'CLAIMABLE', line: `Claimable since ${d.unlockDate} UTC`, color: AMBER, bg: 'rgba(217,164,65,0.12)' }
    default:
      return { badge: 'LOCKED', line: `Locked until ${d.unlockDate} UTC`, color: TEAL, bg: 'rgba(95,184,174,0.12)' }
  }
}

function monogram(sym: string) {
  return Array.from(sym).slice(0, 2).join('').toUpperCase()
}

/** Token avatar: real logo when present, otherwise a muted monogram. Always a brass ring. */
function tokenAvatar(d: OgLock, size: number): El {
  const ring = Math.max(3, Math.round(size / 28))
  const inner = size - ring * 2
  const body = d.logo
    ? img(d.logo, { width: inner, height: inner, objectFit: 'cover' })
    : div({ width: inner, height: inner, alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(circle at 30% 22%, #2c3b3e, #131f22)', color: T2, fontFamily: SANS, fontWeight: 600, fontSize: Math.round(inner * 0.36) }, monogram(d.symbol))
  return div(
    { width: size, height: size, borderRadius: 9999, border: `${ring}px solid ${BRASS}`, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', background: '#0f1b1e' },
    body,
  )
}

function badge(d: OgLock, size = 24): El {
  const s = statusInfo(d)
  return div(
    { alignItems: 'center', gap: 10, padding: `${Math.round(size * 0.38)}px ${Math.round(size * 0.8)}px`, borderRadius: 9999, background: s.bg, border: `1.5px solid ${s.color}`, color: s.color, fontFamily: MONO, fontWeight: 500, fontSize: size, letterSpacing: size * 0.14 },
    [div({ width: size * 0.34, height: size * 0.34, borderRadius: 9999, background: s.color }), s.badge],
  )
}

/**
 * Header lockup = the site header logo (components/Logo.tsx): the real round teal padlock PNG (brand/logo-180.png,
 * same artwork as the navbar's logo-64.png, rounded with a hairline ring) + "ELYLOCK" in Sora semibold, 0.12em tracking.
 * Never redrawn: if the asset is not supplied the icon is simply omitted.
 */
const wordmark = (d: OgData): El =>
  div({ alignItems: 'center', gap: 20 }, [
    d.brand ? img(d.brand, { width: 60, height: 60, borderRadius: 14, border: '1.5px solid rgba(255,255,255,0.14)' }) : null,
    div({ fontFamily: 'Sora', fontWeight: 600, fontSize: 36, letterSpacing: 36 * 0.12, color: '#f7fbfa' }, 'ELYLOCK'),
  ])

const url = (d: OgData, size = 22): El =>
  div({ fontFamily: MONO, fontWeight: 500, fontSize: size, color: T3, letterSpacing: 0.4 }, d.kind === 'lock' ? `elylock.com/proof/${d.lockId}` : 'elylock.com')

function frame(children: (El | null | false)[], bgExtra: (El | null | false)[] = [], base = INK): El {
  return div(
    { width: OG_W, height: OG_H, position: 'relative', background: base, overflow: 'hidden' },
    [
      ...bgExtra,
      img(GRAIN, { position: 'absolute', left: 0, top: 0, width: OG_W, height: OG_H, opacity: 0.035 }),
      ...children,
    ],
  )
}

/** Element tree of a card, ready for satori. */
export function ogTree(d: OgData): El {
  const bg = [
    div({ position: 'absolute', left: 0, top: 0, width: OG_W, height: OG_H, background: 'radial-gradient(ellipse 70% 90% at 82% 40%, rgba(95,184,174,0.10), rgba(11,20,22,0) 70%)' }),
    img(ringsSvg(TEAL, 760, 9, 0.5), { position: 'absolute', right: -250, top: -65, width: 760, height: 760 }),
  ]
  if (d.kind === 'default') {
    return frame(
      [
        div({ position: 'absolute', left: 84, top: 62 }, wordmark(d)),
        div({ position: 'absolute', left: 84, top: 206, flexDirection: 'column', gap: 30 }, [
          div({ fontFamily: SANS, fontWeight: 700, fontSize: 116, lineHeight: 1.0, letterSpacing: -4, color: T1, flexDirection: 'column' }, [div({}, 'Lock tokens.'), div({ color: TEAL }, 'Prove it.')]),
          div({ fontFamily: SANS, fontWeight: 500, fontSize: 28, color: T2, whiteSpace: 'nowrap' }, 'Locks and burns on Elysium, verifiable on-chain.'),
        ]),
        div({ position: 'absolute', left: 84, bottom: 56 }, url(d, 26)),
      ],
      bg,
    )
  }
  const sz = amountSize(d.amount, 140, 800)
  const s = statusInfo(d)
  const tail = d.status === 'BURNED' ? 'cannot be recovered' : d.status === 'UNLOCKED' ? 'by its owner' : `until ${d.unlockDate} UTC`
  return frame(
    [
      div({ position: 'absolute', left: 84, top: 54 }, wordmark(d)),
      div({ position: 'absolute', left: 84, top: 158, flexDirection: 'column' }, [
        div({ alignItems: 'center', gap: 22 }, [
          tokenAvatar(d, 80),
          div({ fontFamily: MONO, fontWeight: 500, fontSize: 46, color: TEAL, letterSpacing: 1 }, `$${clean(d.symbol, 12)}`),
          d.pct ? div({ fontFamily: SANS, fontWeight: 500, fontSize: 32, color: T2, marginLeft: 12 }, `${d.pct} of supply`) : null,
        ]),
        div({ fontFamily: SANS, fontWeight: 700, fontSize: sz, lineHeight: 1, letterSpacing: -sz * 0.035, color: T1, marginTop: 34 }, d.amount),
        div({ alignItems: 'center', gap: 26, marginTop: 40 }, [badge(d, 27), div({ fontFamily: SANS, fontWeight: 500, fontSize: 36, color: T2 }, d.status === 'BURNED' ? 'Permanently burned' : d.status === 'LOCKED' ? tail : s.line)]),
      ]),
      div({ position: 'absolute', left: 84, bottom: 52 }, url(d, 26)),
    ],
    bg,
  )
}

export const OG_FONTS = [
  { name: SANS, file: 'Geist-Medium.ttf', weight: 500 },
  { name: SANS, file: 'Geist-SemiBold.ttf', weight: 600 },
  { name: SANS, file: 'Geist-Bold.ttf', weight: 700 },
  { name: MONO, file: 'GeistMono-Medium.ttf', weight: 500 },
  { name: 'Sora', file: 'Sora-SemiBold.ttf', weight: 600 },
] as const
