// Route code-splitting: one chunk per page, preloadable on hover / idle.
import { lazy } from 'react'

const loaders = {
  dashboard: () => import('./pages/Dashboard'),
  create: () => import('./pages/CreateLock'),
  myLocks: () => import('./pages/MyLocks'),
  explore: () => import('./pages/Explore'),
  tokens: () => import('./pages/Tokens'),
  token: () => import('./pages/TokenPage'),
  proof: () => import('./pages/ProofPage'),
  admin: () => import('./pages/Admin'),
  security: () => import('./pages/Security'),
  developers: () => import('./pages/Developers'),
  docs: () => import('./pages/Docs'),
  vesting: () => import('./pages/Vesting'),
} as const

export const Dashboard = lazy(loaders.dashboard)
export const CreateLock = lazy(loaders.create)
export const MyLocks = lazy(loaders.myLocks)
export const Explore = lazy(loaders.explore)
export const Tokens = lazy(loaders.tokens)
export const TokenPage = lazy(loaders.token)
export const ProofPage = lazy(loaders.proof)
export const Admin = lazy(loaders.admin)
export const Security = lazy(loaders.security)
export const Developers = lazy(loaders.developers)
export const Docs = lazy(loaders.docs)
export const Vesting = lazy(loaders.vesting)

/** Map a URL path to its page chunk loader. */
function loaderFor(path: string) {
  const p = path.split(/[?#]/)[0]
  if (p === '/app') return loaders.dashboard
  if (p.startsWith('/app/create')) return loaders.create
  if (p.startsWith('/app/my-locks')) return loaders.myLocks
  if (p.startsWith('/app/explore')) return loaders.explore
  if (p.startsWith('/app/tokens')) return loaders.tokens
  if (p.startsWith('/app/vesting')) return loaders.vesting
  if (p.startsWith('/token')) return loaders.token
  if (p.startsWith('/proof')) return loaders.proof
  if (p.startsWith('/security')) return loaders.security
  if (p.startsWith('/developers')) return loaders.developers
  if (p.startsWith('/docs')) return loaders.docs
  if (p.startsWith('/admin')) return loaders.admin
  return undefined
}

/** Start downloading a route's chunk (safe to call repeatedly; the browser caches the import). */
export function prefetchRoute(path: string) {
  loaderFor(path)?.().catch(() => {
    /* offline etc.: the real navigation will retry */
  })
}

/** Run `cb` when the browser is idle (falls back to a timeout). Returns a cancel function. */
export function onIdle(cb: () => void, timeout = 4000): () => void {
  const w = window as Window & typeof globalThis
  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(cb, { timeout })
    return () => w.cancelIdleCallback(id)
  }
  const id = globalThis.setTimeout(cb, Math.min(timeout, 2500))
  return () => globalThis.clearTimeout(id)
}

/** Warm every page chunk once the browser is idle after first paint. */
export function prefetchAllRoutesWhenIdle() {
  onIdle(() => Object.values(loaders).forEach((l) => l().catch(() => {})), 5000)
}
