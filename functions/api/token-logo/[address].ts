/**
 * /api/token-logo/:address: same-origin token logo for Elysium (99901), resolved server side, first hit wins:
 *   1. manual override           src/config/logoOverrides.ts
 *   2. launchpad sources         LAUNCHPAD_SOURCES below (only sources verified to expose public token metadata; none yet)
 *   3. DexScreener               info.imageUrl from every base-side pair (best liquidity first), then its address CDN path
 *   4. on-chain metadata         logo() / logoURI() / image() / imageURI() / contractURI() via the official RPC; JSON or image,
 *                                ipfs:// ar:// and https from allow-listed gateways, small base64 data: images
 *   5. nothing                   204 No Content (not an error status) -> the UI draws a monogram
 * Every image is size-capped (512 KB) and must be png/jpeg/webp/gif (never SVG). Hits are cached 7 days, misses 24 hours,
 * so a token whose logo appears later is picked up within a day.
 */
import { LOGO_OVERRIDES } from '../../../src/config/logoOverrides'
import { ELYSIUM_OFFICIAL_RPC } from '../../../src/config/constants'

interface Ctx {
  request: Request
  params: { address?: string | string[] }
}

interface Found {
  body: ArrayBuffer
  type: string
  source: string
}

const MAX_BYTES = 512 * 1024
const MAX_JSON = 64 * 1024
const HIT_TTL = 7 * 86400
const MISS_TTL = 86400

/** Verified launchpad token-metadata sources. Empty on purpose: add an entry only after verifying the endpoint is public, keyless and stable. */
const LAUNCHPAD_SOURCES: { name: string; hosts: string[]; url: (addr: string) => string }[] = []

const dexHost = (h: string) => h === 'dexscreener.com' || h.endsWith('.dexscreener.com')
/**
 * IPFS gateways, in the order they are tried. Verified 11 Nov 2026: gateway.pinata.cloud, 4everland.io and ipfs.filebase.io serve
 * plain fetches; ipfs.io / dweb.link / w3s.link / nftstorage.link answer 429 or service-worker-only, cloudflare-ipfs.com is gone.
 * They stay listed last because they work from some networks and may recover.
 */
const IPFS_GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://4everland.io/ipfs/', 'https://ipfs.filebase.io/ipfs/', 'https://ipfs.io/ipfs/', 'https://dweb.link/ipfs/']
const GATEWAY_HOSTS = [...IPFS_GATEWAYS.map((g) => new URL(g).hostname), 'w3s.link', 'nftstorage.link', 'arweave.net']
const gatewayHost = (h: string) => GATEWAY_HOSTS.includes(h)

// logo(), logoURI(), image(), imageURI(), contractURI(): direct image fields first, the metadata JSON last.
// Launchpad-created Elysium tokens (EACCRAB, 3E7, ELYLOCK) expose logo() = ipfs://<cid> and contractURI() = ipfs://<json>.
const SELECTORS = ['0xfb7f21eb', '0x6bb38b28', '0xf3ccaac0', '0x135d088d', '0xe8a3d485']

const hostOk = (u: string, ok: (h: string) => boolean) => {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && ok(x.hostname)
  } catch {
    return false
  }
}

const IMG = /^image\/(png|jpeg|webp|gif|avif)$/

async function fetchBytes(url: string, ok: (h: string) => boolean, max: number): Promise<{ body: ArrayBuffer; type: string } | null> {
  if (!hostOk(url, ok)) return null
  try {
    const r = await fetch(url, { redirect: 'follow', cf: { cacheTtl: 3600 } } as RequestInit)
    if (!r.ok || !hostOk(r.url || url, ok)) return null
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    const body = await r.arrayBuffer()
    return body.byteLength > 0 && body.byteLength <= max ? { body, type } : null
  } catch {
    return null
  }
}

async function fetchImage(url: string, ok: (h: string) => boolean, source: string): Promise<Found | null> {
  const r = await fetchBytes(url, ok, MAX_BYTES)
  return r && IMG.test(r.type) ? { body: r.body, type: r.type, source } : null
}

/** ipfs:// and ar:// become candidate gateway URLs; https must be an allow-listed gateway; anything else is dropped. */
function gatewayUrls(uri: string): string[] {
  const u = uri.trim()
  if (u.startsWith('ipfs://')) {
    const path = u.slice(7).replace(/^ipfs\//, '')
    return /^[A-Za-z0-9._\-/]+$/.test(path) ? IPFS_GATEWAYS.map((g) => g + path) : []
  }
  if (u.startsWith('ar://')) {
    const id = u.slice(5)
    return /^[A-Za-z0-9_\-/]+$/.test(id) ? [`https://arweave.net/${id}`] : []
  }
  return hostOk(u, gatewayHost) ? [u] : []
}

const b64 = (s: string): ArrayBuffer | null => {
  try {
    const bin = atob(s)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out.buffer
  } catch {
    return null
  }
}

const jsonImageField = (j: unknown): string | null => {
  if (!j || typeof j !== 'object') return null
  const o = j as Record<string, unknown>
  for (const k of ['image', 'logo', 'icon', 'logoURI', 'image_url', 'imageUrl']) if (typeof o[k] === 'string') return o[k] as string
  return null
}

/** Resolve one metadata URI (image or JSON pointing at an image). `depth` stops JSON-in-JSON chains. */
async function resolveUri(uri: string, depth = 0): Promise<Found | null> {
  const s = uri.trim()
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(s)
  if (m) {
    const body = b64(m[2])
    return body && body.byteLength > 0 && body.byteLength <= 256 * 1024 ? { body, type: m[1], source: 'onchain' } : null
  }
  if (depth > 0) {
    for (const g of gatewayUrls(s)) {
      const f = await fetchImage(g, gatewayHost, 'onchain')
      if (f) return f
    }
    return null
  }
  const j = /^data:application\/json(?:;charset=utf-8)?;base64,([A-Za-z0-9+/=]+)$/.exec(s)
  if (j) {
    const buf = b64(j[1])
    if (!buf || buf.byteLength > MAX_JSON) return null
    try {
      const img = jsonImageField(JSON.parse(new TextDecoder().decode(buf)))
      return img ? resolveUri(img, 1) : null
    } catch {
      return null
    }
  }
  for (const g of gatewayUrls(s)) {
    const r = await fetchBytes(g, gatewayHost, MAX_BYTES)
    if (!r) continue
    if (IMG.test(r.type)) return { body: r.body, type: r.type, source: 'onchain' }
    if (r.body.byteLength > MAX_JSON) continue
    try {
      const img = jsonImageField(JSON.parse(new TextDecoder().decode(r.body)))
      if (img) return resolveUri(img, 1)
    } catch {
      /* not JSON: try the next gateway */
    }
  }
  return null
}

/** eth_call a no-arg view function returning `string` (ABI-decoded by hand; no dependencies). */
async function callString(addr: string, selector: string): Promise<string | null> {
  try {
    const r = await fetch(ELYSIUM_OFFICIAL_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: addr, data: selector }, 'latest'] }),
    })
    if (!r.ok) return null
    const j = (await r.json()) as { result?: string }
    const hex = typeof j.result === 'string' ? j.result.replace(/^0x/, '') : ''
    if (hex.length < 128) return null
    const off = parseInt(hex.slice(0, 64), 16) * 2
    const len = parseInt(hex.slice(off, off + 64), 16)
    if (!Number.isFinite(off) || !Number.isFinite(len) || len <= 0 || len > 400_000) return null
    const data = hex.slice(off + 64, off + 64 + len * 2)
    const bytes = new Uint8Array(data.length / 2)
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(data.slice(i * 2, i * 2 + 2), 16)
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

async function fromOverride(lower: string): Promise<Found | null> {
  const url = LOGO_OVERRIDES[lower]
  return url ? fetchImage(url, () => true, 'override') : null
}

async function fromLaunchpads(lower: string): Promise<Found | null> {
  for (const s of LAUNCHPAD_SOURCES) {
    const f = await fetchImage(s.url(lower), (h) => s.hosts.includes(h), `launchpad:${s.name}`)
    if (f) return f
  }
  return null
}

async function fromDexScreener(lower: string): Promise<Found | null> {
  const candidates: string[] = []
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${lower}`, { headers: { accept: 'application/json' }, cf: { cacheTtl: 300 } } as RequestInit)
    if (r.ok) {
      const pairs = (await r.json()) as { baseToken?: { address?: string }; liquidity?: { usd?: number }; info?: { imageUrl?: string } }[]
      if (Array.isArray(pairs)) {
        pairs
          .filter((p) => p?.baseToken?.address?.toLowerCase() === lower && typeof p?.info?.imageUrl === 'string')
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
          .forEach((p) => candidates.push(p.info!.imageUrl as string))
      }
    }
  } catch {
    /* fall through to the CDN path */
  }
  candidates.push(`https://dd.dexscreener.com/ds-data/tokens/elysium/${lower}.png`)
  for (const c of candidates) {
    const f = await fetchImage(c, dexHost, 'dexscreener')
    if (f) return f
  }
  return null
}

async function fromChain(addr: string): Promise<Found | null> {
  for (const sel of SELECTORS) {
    const uri = await callString(addr, sel)
    if (!uri) continue
    const f = await resolveUri(uri)
    if (f) return f
  }
  return null
}

export const onRequestGet = async ({ request, params }: Ctx) => {
  const raw = Array.isArray(params.address) ? params.address[0] : params.address
  const addr = (raw ?? '').replace(/\.(png|webp)$/i, '')
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return new Response(null, { status: 400 })
  const lower = addr.toLowerCase()

  const cache = (globalThis as unknown as { caches?: { default: Cache } }).caches?.default
  const key = new Request(new URL(`/api/token-logo/${lower}`, request.url).toString())
  const hit = cache ? await cache.match(key) : undefined
  if (hit) {
    // misses are stored as an empty 200 marker (the Cache API cannot hold a bodiless 204)
    if (hit.headers.get('x-logo-miss')) return new Response(null, { status: 204, headers: { 'cache-control': `public, max-age=${MISS_TTL}`, 'access-control-allow-origin': '*' } })
    return hit
  }

  let found: Found | null = null
  for (const step of [() => fromOverride(lower), () => fromLaunchpads(lower), () => fromDexScreener(lower), () => fromChain(lower)]) {
    found = await step()
    if (found) break
  }

  if (found) {
    const res = new Response(found.body, {
      headers: {
        'content-type': found.type,
        'cache-control': `public, max-age=${HIT_TTL}`,
        'access-control-allow-origin': '*',
        'x-content-type-options': 'nosniff',
        'x-logo-source': found.source,
      },
    })
    if (cache) await cache.put(key, res.clone()).catch(() => undefined)
    return res
  }
  const miss = new Response(null, { status: 204, headers: { 'cache-control': `public, max-age=${MISS_TTL}`, 'access-control-allow-origin': '*' } })
  if (cache) await cache.put(key, new Response('', { status: 200, headers: { 'x-logo-miss': '1', 'cache-control': `public, max-age=${MISS_TTL}` } })).catch(() => undefined)
  return miss
}
