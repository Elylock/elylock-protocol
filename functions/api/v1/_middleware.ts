/**
 * /api/v1/*: public, read-only, keyless ELYLOCK API. Docs: /developers, spec: /api/v1/openapi.json (docs/openapi.json).
 * This middleware answers CORS preflight, rejects non-GET methods, applies a light per-IP rate limit
 * and turns any uncaught error into the standard { error: { code, message } } body.
 */
import { ApiError } from '../../../src/api/format'
import { CORS_HEADERS, RATE_LIMIT, errorResponse, rateLimit } from '../../../src/api/http'

interface Ctx {
  request: Request
  next: () => Promise<Response>
}

export const onRequest = async ({ request, next }: Ctx): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const r = errorResponse(request, new ApiError(405, 'METHOD_NOT_ALLOWED', 'This API is read-only: use GET'))
    r.headers.set('Allow', 'GET, HEAD, OPTIONS')
    return r
  }
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  const rl = rateLimit(ip)
  if (!rl.ok) {
    const r = errorResponse(request, new ApiError(429, 'RATE_LIMITED', `Too many requests: limit is ${RATE_LIMIT} per minute per IP`))
    r.headers.set('X-RateLimit-Limit', String(RATE_LIMIT))
    r.headers.set('X-RateLimit-Remaining', '0')
    return r
  }
  let res: Response
  try {
    res = await next()
  } catch (e) {
    res = errorResponse(request, e)
  }
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(CORS_HEADERS)) out.headers.set(k, v)
  out.headers.set('X-RateLimit-Limit', String(RATE_LIMIT))
  out.headers.set('X-RateLimit-Remaining', String(rl.remaining))
  return out
}
