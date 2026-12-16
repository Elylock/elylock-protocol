// Pure, dependency-free renderer for the /proof/:lockId social meta tags.
// Used by functions/proof/[lockId].ts and by scripts/test-proof-xss.ts.
// Every dynamic value is sanitized (control chars stripped, truncated) and HTML-escaped.
import { cleanLabel, cleanSymbol, escapeHtml } from './sanitize.ts'

export interface ProofMetaInput {
  lockId: string
  /** Already formatted amount, e.g. "1,000,000" */
  amount: string
  symbol: string
  label?: string
  /** unix seconds */
  unlockTime: number
  burned: boolean
  /** set by the server when symbol/decimals could not be read (never cached) */
  degraded?: boolean
}

export interface ProofMeta {
  title: string
  description: string
  image: string
  url: string
}

const DEFAULT_DESC = 'Locked on ElyLock. The token locker of Elysium Chain.'

/** YYYY-MM-DD (UTC) */
export const ymdUtc = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10)

/**
 * Builds plain-text (unescaped) meta values. `data` null → generic proof page.
 * `cardPath` (server, functions/proof): the X card's site path from src/og/staticCard.ts, i.e. the pre-rendered
 * /og/locks/<id>.png when it exists; any other value → the default card /og/elylock-x.png.
 * Omitted (browser): /api/og/<id>.png, which redirects to the same file.
 */
export function buildProofMeta(site: string, lockId: string, data: ProofMetaInput | null, cardPath?: string): ProofMeta {
  const id = /^\d{1,30}$/.test(lockId) ? lockId : ''
  const url = `${site}/proof/${id}`
  const image =
    cardPath !== undefined
      ? `${site}${/^\/og\/locks\/\d{1,30}\.png$/.test(cardPath) ? cardPath : '/og/elylock-x.png'}`
      : id
        ? `${site}/api/og/${id}.png`
        : `${site}/og/elylock-x.png`
  if (!data) return { title: `Lock proof #${id} | ElyLock`, description: DEFAULT_DESC, image, url }
  const sym = cleanSymbol(data.symbol)
  const amount = data.amount.replace(/[^0-9.,]/g, '') || '0'
  const label = data.label ? cleanLabel(data.label) : ''
  const title = data.burned
    ? `${amount} $${sym} permanently burned | ElyLock`
    : `${amount} $${sym} locked until ${ymdUtc(data.unlockTime)} UTC | ElyLock`
  const description = label ? `${DEFAULT_DESC} Label: “${label}”` : DEFAULT_DESC
  return { title, description, image, url }
}

/**
 * Rewrites <title> and the known meta tags in the SPA's index.html.
 * Values are escaped here, so callers pass plain text.
 */
export function injectProofMeta(html: string, meta: ProofMeta): string {
  const t = escapeHtml(meta.title)
  const d = escapeHtml(meta.description)
  const img = escapeHtml(meta.image)
  const url = escapeHtml(meta.url)
  const setContent = (src: string, attr: 'name' | 'property', key: string, value: string) =>
    src.replace(
      new RegExp(`(<meta\\s+${attr}="${key.replace(/[.:]/g, (c) => '\\' + c)}"\\s+content=")[^"]*(")`, 'i'),
      (_m, a: string, b: string) => a + value + b,
    )
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${t}</title>`)
  out = setContent(out, 'property', 'og:title', t)
  out = setContent(out, 'name', 'twitter:title', t)
  out = setContent(out, 'name', 'description', d)
  out = setContent(out, 'property', 'og:description', d)
  out = setContent(out, 'name', 'twitter:description', d)
  out = setContent(out, 'property', 'og:url', url)
  out = setContent(out, 'property', 'og:image', img)
  out = setContent(out, 'name', 'twitter:image', img)
  return out
}
