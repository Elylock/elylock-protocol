/**
 * Runtime renderer for /api/og/:lockId.png (satori + resvg-wasm inside the Worker). DISABLED on the free plan: rendering
 * exceeds the Workers CPU limit (Error 1102). functions/api/og/[lockId].ts only imports this module (lazily) when
 * OG_RUNTIME_RENDER is "true", e.g. after upgrading to Workers Paid. Meanwhile cards are pre-rendered at build time by
 * scripts/og-prerender.mjs into public/og/locks/<id>.png.
 *
 * - Lock data is read on-chain (getLock + token symbol/decimals/totalSupply); contract and RPCs come from src/config/constants.ts.
 * - The token logo comes from our own resolver (/api/token-logo/:address). If it is not ready within LOGO_WAIT_MS the card is drawn
 *   with a monogram and cached only briefly, while the resolver keeps working in the background (waitUntil).
 * - Nothing here prints a contract or wallet address. Every on-chain string is sanitised (src/lib/sanitize.ts) and rendered as
 *   vector paths, so it cannot inject markup.
 * - Any failure falls back to the static default card (public/og/elylock-x.png). Complete cards are cached long.
 * The layout itself lives in src/og/card.ts.
 */
// Must stay the first import: satori's bundled HarfBuzz needs it at module load (see the file for why).
import './workerShim'
import satori, { init as initSatori } from 'satori/standalone'
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import { createPublicClient, erc20Abi, fallback, formatUnits, http, parseAbi } from 'viem'
// Compiled-wasm imports: Workers cannot compile wasm from bytes at runtime, so both engines are bundled as modules.
// @ts-expect-error wasm module import (resolved by wrangler's bundler)
import layoutWasm from '../../node_modules/satori/layout.wasm'
// @ts-expect-error wasm module import (resolved by wrangler's bundler)
import resvgWasm from '../../node_modules/@resvg/resvg-wasm/index_bg.wasm'
import { ELYLOCK_CONTRACT_ADDRESS, ELYSIUM_RPC_URLS, isContractDeployed } from '../config/constants'
import { formatDateShort, formatPct } from '../lib/format'
import { cleanSymbol } from '../lib/sanitize'
import { OG_FONTS, OG_H, OG_W, ogTree, type OgLock, type OgStatus } from './card'

const abi = parseAbi([
  'function lockCount() view returns (uint256)',
  'function getLock(uint256) view returns ((address owner, address token, uint256 amount, uint256 unlockTime, bool burned, bool withdrawn, string label))',
])

const LOGO_WAIT_MS = 3500
const MAX_LOGO_BYTES = 512 * 1024
const FULL_CACHE = 'public, max-age=600, s-maxage=86400, stale-while-revalidate=604800'
const SHORT_CACHE = 'public, max-age=120, s-maxage=120'

export interface OgCtx {
  request: Request
  env: { ASSETS: { fetch: (r: Request | string) => Promise<Response> } }
  waitUntil?: (p: Promise<unknown>) => void
}

let engines: Promise<void> | undefined
function ensureEngines() {
  engines ??= (async () => {
    await initSatori(layoutWasm)
    await initWasm(resvgWasm)
  })()
  return engines
}

let fontCache: Promise<{ name: string; weight: 500 | 600 | 700; style: 'normal'; data: ArrayBuffer }[]> | undefined
function loadFonts(ctx: OgCtx) {
  fontCache ??= Promise.all(
    OG_FONTS.map(async (f) => {
      const r = await ctx.env.ASSETS.fetch(new URL(`/fonts/og/${f.file}`, ctx.request.url).toString())
      if (!r.ok) throw new Error(`font ${f.file}: ${r.status}`)
      return { name: f.name, weight: f.weight as 500 | 600 | 700, style: 'normal' as const, data: await r.arrayBuffer() }
    }),
  ).catch((e) => {
    fontCache = undefined
    throw e
  })
  return fontCache
}

let brandCache: Promise<string | undefined> | undefined
/** The real ElyLock logo (same artwork as the site header), as a data URL. Omitted (never redrawn) if it cannot be loaded. */
function loadBrand(ctx: OgCtx) {
  brandCache ??= (async () => {
    const r = await ctx.env.ASSETS.fetch(new URL('/brand/logo-180.png', ctx.request.url).toString())
    if (!r.ok) return undefined
    const bytes = new Uint8Array(await r.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return `data:image/png;base64,${btoa(bin)}`
  })().catch(() => {
    brandCache = undefined
    return undefined
  })
  return brandCache
}

const fmtAmount = (raw: bigint, dec: number) => {
  const n = Number(formatUnits(raw, dec))
  return Number.isFinite(n) && n < 9e15 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : raw.toString()
}

async function readLock(id: bigint): Promise<(Omit<OgLock, 'logo'> & { token: string }) | null> {
  if (!isContractDeployed) return null
  const client = createPublicClient({ transport: fallback(ELYSIUM_RPC_URLS.map((u) => http(u, { timeout: 4500 }))) })
  const count = await client.readContract({ address: ELYLOCK_CONTRACT_ADDRESS, abi, functionName: 'lockCount' })
  if (id >= count) return null
  const lock = await client.readContract({ address: ELYLOCK_CONTRACT_ADDRESS, abi, functionName: 'getLock', args: [id] })
  const [symbol, decimals, supply] = await Promise.all([
    client.readContract({ address: lock.token, abi: erc20Abi, functionName: 'symbol' }).catch(() => 'TOKEN'),
    client.readContract({ address: lock.token, abi: erc20Abi, functionName: 'decimals' }).catch(() => 18),
    client.readContract({ address: lock.token, abi: erc20Abi, functionName: 'totalSupply' }).catch(() => undefined),
  ])
  const dec = Number(decimals) >= 0 && Number(decimals) <= 77 ? Number(decimals) : 18
  const now = Math.floor(Date.now() / 1000)
  const status: OgStatus = lock.burned ? 'BURNED' : lock.withdrawn ? 'UNLOCKED' : now >= Number(lock.unlockTime) ? 'CLAIMABLE' : 'LOCKED'
  return {
    kind: 'lock',
    lockId: id.toString(),
    symbol: cleanSymbol(String(symbol)),
    amount: fmtAmount(lock.amount, dec),
    pct: formatPct(lock.amount, supply as bigint | undefined),
    status,
    unlockDate: formatDateShort(lock.unlockTime),
    token: lock.token,
  }
}

/** Token logo as a data URL (png/jpeg/gif only: what satori can draw), or undefined. Reports whether the resolver was still busy. */
async function fetchLogo(token: string, ctx: OgCtx): Promise<{ logo?: string; pending: boolean }> {
  const url = new URL(`/api/token-logo/${token}`, ctx.request.url).toString()
  const work = fetch(url).then(async (r) => {
    if (r.status !== 200) return { logo: undefined as string | undefined }
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim()
    if (!/^image\/(png|jpeg|gif)$/.test(type)) return { logo: undefined }
    const buf = await r.arrayBuffer()
    if (buf.byteLength === 0 || buf.byteLength > MAX_LOGO_BYTES) return { logo: undefined }
    let bin = ''
    const bytes = new Uint8Array(buf)
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { logo: `data:${type};base64,${btoa(bin)}` }
  })
  const timeout = new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), LOGO_WAIT_MS))
  const first = await Promise.race([work.catch(() => ({ logo: undefined })), timeout])
  if (first === 'timeout') {
    // let the resolver finish and fill its cache for the next request
    ctx.waitUntil?.(work.catch(() => undefined))
    return { logo: undefined, pending: true }
  }
  return { logo: first.logo, pending: false }
}

async function defaultCard(ctx: OgCtx, cache: string, reason: string): Promise<Response> {
  const r = await ctx.env.ASSETS.fetch(new URL('/og/elylock-x.png', ctx.request.url).toString())
  const h = new Headers(r.headers)
  h.set('Content-Type', 'image/png')
  h.set('Cache-Control', cache)
  h.set('X-Og-Fallback', reason)
  return new Response(r.body, { status: 200, headers: h })
}

/** Renders the card for a validated numeric lock id. */
export async function renderLockCard(ctx: OgCtx, lockId: string): Promise<Response> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
  const key = new Request(new URL(`/api/og/${lockId}.png`, ctx.request.url).toString())
  const hit = cache ? await cache.match(key) : undefined
  if (hit) return hit

  try {
    const lock = await readLock(BigInt(lockId))
    if (!lock) return defaultCard(ctx, SHORT_CACHE, 'no-lock')
    const { token, ...card } = lock
    const [{ logo, pending }, fonts, brand] = await Promise.all([fetchLogo(token, ctx), loadFonts(ctx), loadBrand(ctx), ensureEngines()])
    const svg = await satori(ogTree({ ...card, logo, brand }) as never, { width: OG_W, height: OG_H, fonts })
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: OG_W } }).render().asPng()
    const res = new Response(png, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': pending ? SHORT_CACHE : FULL_CACHE,
        'X-Content-Type-Options': 'nosniff',
        'X-Og-Logo': logo ? 'token' : pending ? 'pending' : 'monogram',
      },
    })
    if (cache && !pending) {
      const put = cache.put(key, res.clone()).catch(() => undefined)
      if (ctx.waitUntil) ctx.waitUntil(put)
      else await put
    }
    return res
  } catch (e) {
    console.error('og render failed:', e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e))
    const detail = e instanceof Error ? `${e.message} | ${(e.stack ?? '').split('\n').slice(1, 4).join(' <- ')}` : 'unknown'
    return defaultCard(ctx, SHORT_CACHE, `error:${detail.replace(/\s+/g, ' ').replace(/[^\x20-\x7E]/g, '?').slice(0, 480)}`)
  }
}
