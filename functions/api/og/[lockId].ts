/**
 * /api/og/:lockId.png: per-lock X / Open Graph card.
 *
 * Default (free plan): 302 to the card pre-rendered at build time (public/og/locks/<id>.png, scripts/og-prerender.mjs),
 * or to the default card (public/og/elylock-x.png) when that lock has no pre-rendered card yet. Rendering satori in the
 * Worker exceeded the free-plan CPU limit (Error 1102), so nothing is rendered here.
 *
 * OG_RUNTIME_RENDER: set the Pages environment variable OG_RUNTIME_RENDER=true (e.g. after upgrading to Workers Paid) to
 * render live again with src/og/runtimeRender.ts. That module is imported lazily, so while the flag is off satori and
 * HarfBuzz are never even loaded.
 */
import { cardPathFor } from '../../../src/og/staticCard'

const OG_RUNTIME_RENDER_DEFAULT = false

interface Ctx {
  request: Request
  params: { lockId?: string | string[] }
  env: { ASSETS: { fetch: (r: Request | string) => Promise<Response> }; OG_RUNTIME_RENDER?: string }
  waitUntil?: (p: Promise<unknown>) => void
}

const runtimeRenderOn = (env: Ctx['env']) =>
  env.OG_RUNTIME_RENDER === undefined ? OG_RUNTIME_RENDER_DEFAULT : env.OG_RUNTIME_RENDER.trim().toLowerCase() === 'true'

export const onRequestGet = async (ctx: Ctx) => {
  const raw = Array.isArray(ctx.params.lockId) ? ctx.params.lockId[0] : ctx.params.lockId
  const id = /^(\d{1,30})(?:\.png)?$/.exec(raw ?? '')?.[1] ?? ''

  if (id && runtimeRenderOn(ctx.env)) {
    const { renderLockCard } = await import('../../../src/og/runtimeRender')
    return renderLockCard(ctx, id)
  }

  const target = new URL(await cardPathFor(ctx.env.ASSETS, ctx.request.url, id), ctx.request.url).toString()
  return new Response(null, {
    status: 302,
    // short: a lock created after the last build gets its own card on the next deploy
    headers: { Location: target, 'Cache-Control': 'public, max-age=300, s-maxage=300' },
  })
}
