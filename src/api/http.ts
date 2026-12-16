// Public API v1: HTTP plumbing (JSON, CORS, ETag, Cache API, per-IP rate limit) for functions/api/v1.
import { ApiError, errorBody } from './format.ts'

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag, X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After',
  'Access-Control-Max-Age': '86400',
}

const BASE_HEADERS: Record<string, string> = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

/** FNV-1a 32-bit, hex: cheap content hash for weak ETags (sync, no crypto.subtle needed). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export const etagFor = (body: string) => `W/"${fnv1a(body)}-${body.length.toString(36)}"`

function etagMatches(req: Request, etag: string): boolean {
  const inm = req.headers.get('If-None-Match')
  if (!inm) return false
  return inm.split(',').some((t) => t.trim() === etag || t.trim() === '*')
}

const cacheControl = (maxAge: number) =>
  maxAge > 0 ? `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=${Math.max(30, maxAge)}` : 'no-store'

export function jsonResponse(req: Request, text: string, status: number, maxAge: number, extra: Record<string, string> = {}): Response {
  const etag = etagFor(text)
  const headers = new Headers({ ...BASE_HEADERS, 'Cache-Control': cacheControl(maxAge), ETag: etag, ...extra })
  if (status === 200 && etagMatches(req, etag)) return new Response(null, { status: 304, headers })
  return new Response(req.method === 'HEAD' ? null : text, { status, headers })
}

export function errorResponse(req: Request, e: unknown): Response {
  if (e instanceof ApiError) {
    const maxAge = e.status === 400 ? 300 : e.status === 404 ? 15 : 0
    const extra: Record<string, string> = e.status === 429 ? { 'Retry-After': '60' } : {}
    return jsonResponse(req, JSON.stringify(errorBody(e.code, e.message)), e.status, maxAge, extra)
  }
  return jsonResponse(req, JSON.stringify(errorBody('INTERNAL_ERROR', 'Unexpected error')), 500, 0)
}

// ---------- endpoint wrapper with Cache API ----------

export interface PagesCtx<P = Record<string, string | string[]>> {
  request: Request
  params: P
  waitUntil?: (p: Promise<unknown>) => void
}

export interface Result {
  body: unknown
  /** seconds; also the edge-cache lifetime */
  maxAge: number
}

const edgeCache = (): Cache | undefined => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default

/** Cache key: same path, query params sorted (so ?a=1&b=2 and ?b=2&a=1 share an entry). */
export function cacheKeyUrl(u: URL): string {
  const k = new URL(u.origin + u.pathname)
  ;[...u.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).forEach(([a, b]) => k.searchParams.append(a, b))
  return k.toString()
}

/** Runs `handler` behind the Cache API (keyed by URL) and returns JSON with ETag / Cache-Control / CORS. */
export function endpoint<P>(handler: (ctx: PagesCtx<P>, url: URL) => Promise<Result>) {
  return async (ctx: PagesCtx<P>): Promise<Response> => {
    const { request } = ctx
    const url = new URL(request.url)
    const cache = edgeCache()
    const key = new Request(cacheKeyUrl(url))
    try {
      if (cache) {
        const hit = await cache.match(key).catch(() => undefined)
        if (hit) {
          const text = await hit.text()
          const maxAge = Number(hit.headers.get('X-Api-Max-Age') ?? '30')
          return jsonResponse(request, text, 200, maxAge, { 'X-Cache': 'HIT' })
        }
      }
      const { body, maxAge } = await handler(ctx, url)
      const text = JSON.stringify(body)
      if (cache && maxAge > 0) {
        const put = cache
          .put(key, new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${maxAge}`, 'X-Api-Max-Age': String(maxAge) } }))
          .catch(() => {})
        if (ctx.waitUntil) ctx.waitUntil(put)
      }
      return jsonResponse(request, text, 200, maxAge, { 'X-Cache': 'MISS' })
    } catch (e) {
      return errorResponse(request, e)
    }
  }
}

// ---------- rate limit ----------

/**
 * Best-effort fixed-window limit per IP, per Worker isolate (free: no KV / Durable Object).
 * It stops a single client hammering one edge location; it is not a global quota.
 */
export const RATE_LIMIT = 120 // requests
export const RATE_WINDOW_MS = 60_000
const hits = new Map<string, { n: number; reset: number }>()

export function rateLimit(ip: string, now = Date.now()): { ok: boolean; remaining: number; reset: number } {
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
  let e = hits.get(ip)
  if (!e || e.reset <= now) {
    e = { n: 0, reset: now + RATE_WINDOW_MS }
    hits.set(ip, e)
  }
  e.n++
  return { ok: e.n <= RATE_LIMIT, remaining: Math.max(0, RATE_LIMIT - e.n), reset: e.reset }
}

/** Origin used to build absolute URLs in responses (proofUrl, logo, ogImage). */
export const originOf = (url: URL) => url.origin

export function param(p: string | string[] | undefined): string {
  return Array.isArray(p) ? p.join('/') : String(p ?? '')
}
