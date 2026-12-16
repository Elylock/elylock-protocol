/**
 * /og/:name (legacy URLs already embedded in shared posts). Pages runs a matching Function BEFORE static assets,
 * so this route must hand every static file under /og/ (the default card) back to the asset store:
 *   /og/<n>.png        -> 302 /api/og/<n>.png (the generated per-lock card)
 *   /og/default.png    -> the static default card
 *   anything else      -> served from the asset store as is (e.g. /og/elylock-x.png)
 */
interface Ctx {
  request: Request
  params: { image?: string | string[] }
  env: { ASSETS: { fetch: (r: Request | string) => Promise<Response> } }
}

export const onRequestGet = ({ request, params, env }: Ctx) => {
  const raw = Array.isArray(params.image) ? params.image[0] : params.image
  const m = /^(\d{1,30})\.png$/.exec(raw ?? '')
  if (m) return Response.redirect(new URL(`/api/og/${m[1]}.png`, request.url).toString(), 302)
  if (raw === 'default.png') return env.ASSETS.fetch(new URL('/og/elylock-x.png', request.url).toString())
  return env.ASSETS.fetch(request)
}
