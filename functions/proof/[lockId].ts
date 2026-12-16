/**
 * Cloudflare Pages Function: server-renders per-lock <title> / og:* / twitter:* tags on /proof/:lockId
 * so link previews (X, Telegram, Discord) show the real amount + symbol + date. The SPA (index.html)
 * is still the body; React takes over in the browser.
 *
 * - Contract address + RPCs come from the single source of truth: src/config/constants.ts
 * - All on-chain strings are sanitized + HTML-escaped (src/lib/proofMeta.ts, tested by scripts/test-proof-xss.ts)
 * - RPC result cached ~60s per lock (Cache API) and the response sent with Cache-Control: max-age=60
 */
import { createPublicClient, erc20Abi, fallback, formatUnits, http, parseAbi } from 'viem'
import {
  ELYLOCK_CONTRACT_ADDRESS,
  ELYSIUM_RPC_URLS,
  SITE_URL,
  isContractDeployed,
} from '../../src/config/constants'
import { buildProofMeta, injectProofMeta, type ProofMetaInput } from '../../src/lib/proofMeta'
import { cardPathFor } from '../../src/og/staticCard'

const abi = parseAbi([
  'function lockCount() view returns (uint256)',
  'function getLock(uint256) view returns ((address owner, address token, uint256 amount, uint256 unlockTime, bool burned, bool withdrawn, string label))',
])

const CACHE_SECONDS = 60

interface Ctx {
  request: Request
  params: { lockId: string }
  env: { ASSETS: { fetch: (r: Request | string) => Promise<Response> } }
  waitUntil?: (p: Promise<unknown>) => void
}

async function readLock(id: bigint): Promise<ProofMetaInput | null> {
  if (!isContractDeployed) return null
  const client = createPublicClient({
    transport: fallback(ELYSIUM_RPC_URLS.map((u) => http(u, { timeout: 4000 }))),
  })
  const count = await client.readContract({ address: ELYLOCK_CONTRACT_ADDRESS, abi, functionName: 'lockCount' })
  if (id >= count) return null
  const lock = await client.readContract({ address: ELYLOCK_CONTRACT_ADDRESS, abi, functionName: 'getLock', args: [id] })
  let degraded = false
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address: lock.token, abi: erc20Abi, functionName: 'symbol' }).catch(() => ((degraded = true), 'TOKEN')),
    client.readContract({ address: lock.token, abi: erc20Abi, functionName: 'decimals' }).catch(() => ((degraded = true), 18)),
  ])
  const dec = Number(decimals)
  const amount = Math.round(Number(formatUnits(lock.amount, dec >= 0 && dec <= 77 ? dec : 18))).toLocaleString('en-US')
  return {
    lockId: id.toString(),
    amount,
    symbol: String(symbol),
    label: lock.label,
    unlockTime: Number(lock.unlockTime),
    burned: lock.burned,
    degraded,
  }
}

/** Lock data cached for CACHE_SECONDS via the Cache API (no-op where caches is unavailable). */
async function readLockCached(id: bigint, ctx: Ctx): Promise<ProofMetaInput | null> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
  const key = new Request(`${SITE_URL}/__proof-cache/${ELYLOCK_CONTRACT_ADDRESS}/${id}`)
  if (cache) {
    const hit = await cache.match(key)
    if (hit) return (await hit.json()) as ProofMetaInput | null
  }
  const data = await readLock(id)
  // Never cache a degraded read (symbol/decimals unavailable): the next request retries the RPC.
  if (cache && !data?.degraded) {
    const put = cache.put(
      key,
      new Response(JSON.stringify(data), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
      }),
    )
    if (ctx.waitUntil) ctx.waitUntil(put)
    else await put
  }
  return data
}

export const onRequestGet = async (ctx: Ctx) => {
  const { request, params, env } = ctx
  const page = await env.ASSETS.fetch(new URL('/', request.url).toString())
  const raw = String(params.lockId)
  if (!/^\d{1,30}$/.test(raw)) return page

  const [data, cardPath] = await Promise.all([
    // RPC down / contract not deployed → generic but valid page
    readLockCached(BigInt(raw), ctx).catch((): ProofMetaInput | null => null),
    // pre-rendered card (scripts/og-prerender.mjs) or the default card; never rendered at runtime
    cardPathFor(env.ASSETS, request.url, raw),
  ])

  const html = injectProofMeta(await page.text(), buildProofMeta(SITE_URL, raw, data, cardPath))
  const headers = new Headers(page.headers)
  headers.set('Content-Type', 'text/html; charset=utf-8')
  headers.set('Cache-Control', `public, max-age=${CACHE_SECONDS}`)
  headers.delete('Content-Length')
  headers.delete('ETag')
  return new Response(html, { status: 200, headers })
}
