// Locates the pre-rendered X card for a lock (public/og/locks/<id>.png, written by scripts/og-prerender.mjs).
// Used by functions/proof/[lockId].ts and functions/api/og/[lockId].ts. No rendering happens at runtime.

export const DEFAULT_CARD_PATH = '/og/elylock-x.png'
export const lockCardPath = (lockId: string) => `/og/locks/${lockId}.png`

interface Assets {
  fetch: (r: Request | string) => Promise<Response>
}

/**
 * Path of the pre-rendered card when it exists, otherwise the default card.
 * The content-type check matters: for a missing file the SPA fallback (`/* /index.html 200`) answers 200 with HTML.
 */
export async function cardPathFor(assets: Assets, origin: string, lockId: string): Promise<string> {
  if (!/^\d{1,30}$/.test(lockId)) return DEFAULT_CARD_PATH
  try {
    const r = await assets.fetch(new URL(lockCardPath(lockId), origin).toString())
    const type = r.headers.get('content-type') ?? ''
    await r.body?.cancel()
    return r.ok && type.startsWith('image/png') ? lockCardPath(lockId) : DEFAULT_CARD_PATH
  } catch {
    return DEFAULT_CARD_PATH
  }
}
