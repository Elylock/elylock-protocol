// DexScreener market data for tokens locked on ElyLock. Chain slug "elysium".
// NOTE: do NOT use GeckoTerminal's "elysium": that slug is a different chain (Vulcan Forged).
// Requests are batched (≤30 addresses per call, 25 ms collection window), the best pair (highest liquidity) is used,
// and every field is validated: only numbers and https dexscreener.com URLs are ever kept (never third-party strings).

export interface DexInfo {
  priceUsd?: number
  /** marketCap, falling back to fdv */
  marketCap?: number
  liquidityUsd?: number
  /** https://dexscreener.com/elysium/<pair> */
  url?: string
  /** token logo served by DexScreener's CDN */
  imageUrl?: string
}

const API = 'https://api.dexscreener.com/tokens/v1/elysium'
const BATCH = 30
const WINDOW_MS = 25

interface Pair {
  url?: unknown
  baseToken?: { address?: unknown }
  quoteToken?: { address?: unknown }
  priceUsd?: unknown
  priceNative?: unknown
  liquidity?: { usd?: unknown }
  fdv?: unknown
  marketCap?: unknown
  info?: { imageUrl?: unknown }
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

function safeUrl(v: unknown, hostSuffix: string): string | undefined {
  if (typeof v !== 'string') return undefined
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && (u.hostname === hostSuffix || u.hostname.endsWith(`.${hostSuffix}`)) ? u.toString() : undefined
  } catch {
    return undefined
  }
}

const addrOf = (t: { address?: unknown } | undefined) => (typeof t?.address === 'string' ? t.address.toLowerCase() : undefined)

/**
 * Pure: normalise DexScreener pairs per token (addresses compared case-insensitively).
 * - base-side pairs: highest liquidity wins for price / market cap / url.
 * - image: DexScreener attaches info.imageUrl to the BASE token only, so it is read from every base-side pair
 *   (best liquidity first) rather than just the best pair.
 * - quote-side pairs (our token is the quote): used only when the token has no base-side pair; price is derived as
 *   priceUsd / priceNative, never an image (it would belong to the other token).
 */
export function bestPairs(pairs: unknown): Map<string, DexInfo> {
  if (!Array.isArray(pairs)) return new Map()
  const base = new Map<string, { liq: number; info: DexInfo }>()
  const quote = new Map<string, { liq: number; info: DexInfo }>()
  const images = new Map<string, { liq: number; url: string }>()
  for (const p of pairs as Pair[]) {
    const liq = num(p?.liquidity?.usd) ?? 0
    const url = safeUrl(p?.url, 'dexscreener.com')
    const b = addrOf(p?.baseToken)
    if (b) {
      const img = safeUrl(p.info?.imageUrl, 'dexscreener.com')
      const im = images.get(b)
      if (img && (!im || liq > im.liq)) images.set(b, { liq, url: img })
      const cur = base.get(b)
      if (!cur || liq > cur.liq) {
        base.set(b, { liq, info: { priceUsd: num(p.priceUsd), marketCap: num(p.marketCap) ?? num(p.fdv), liquidityUsd: num(p.liquidity?.usd), url } })
      }
    }
    const q = addrOf(p?.quoteToken)
    if (q) {
      const usd = num(p.priceUsd)
      const nat = num(p.priceNative)
      const cur = quote.get(q)
      if (!cur || liq > cur.liq) {
        quote.set(q, { liq, info: { priceUsd: usd !== undefined && nat ? usd / nat : undefined, liquidityUsd: num(p.liquidity?.usd), url } })
      }
    }
  }
  const out = new Map<string, DexInfo>()
  for (const [k, v] of quote) out.set(k, v.info)
  for (const [k, v] of base) out.set(k, { ...v.info, imageUrl: images.get(k)?.url })
  return out
}

type Waiter = { resolve: (v: DexInfo | null) => void }
const queue = new Map<string, Waiter[]>()
let timer: ReturnType<typeof setTimeout> | undefined

async function flush() {
  timer = undefined
  const entries = [...queue]
  queue.clear()
  for (let i = 0; i < entries.length; i += BATCH) {
    const chunk = entries.slice(i, i + BATCH)
    let result = new Map<string, DexInfo>()
    try {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 8000)
      const r = await fetch(`${API}/${chunk.map(([a]) => a).join(',')}`, { signal: ctl.signal, headers: { accept: 'application/json' } })
      clearTimeout(t)
      if (r.ok) result = bestPairs(await r.json())
    } catch {
      /* unreachable: callers get null and show "—", never made-up numbers */
    }
    for (const [addr, waiters] of chunk) {
      const info = result.get(addr) ?? null
      waiters.forEach((w) => w.resolve(info))
    }
  }
}

/** Batched lookup: calls made within the same 25 ms window share one HTTP request (max 30 tokens each). */
export function loadDex(address: string): Promise<DexInfo | null> {
  const key = address.toLowerCase()
  return new Promise((resolve) => {
    const w = queue.get(key)
    if (w) w.push({ resolve })
    else queue.set(key, [{ resolve }])
    if (!timer) timer = setTimeout(flush, WINDOW_MS)
  })
}

/** $ formatting that stays readable for tiny prices: 3.338e-6 -> "$0.000003338", 1234567 -> "$1.23M". */
export function formatUsd(n: number | undefined): string {
  if (n === undefined) return '—'
  if (n === 0) return '$0'
  if (n >= 1000) return `$${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)}`
  if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  const d = Math.min(12, Math.max(2, 3 - Math.floor(Math.log10(n))))
  return `$${n.toFixed(d)}`
}
