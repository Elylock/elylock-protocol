// Tiny bridge between the always-present shell (ConnectButton) and the lazily loaded
// ConnectKit UI (WalletHost). Lets us keep ConnectKit out of the startup bundle.

type Listener = () => void
let openListener: Listener | null = null
let pendingOpen = false
let hostRequested = false
const hostListeners = new Set<Listener>()

/** Load the ConnectKit chunk (no-op after the first call). */
export function requestWalletHost() {
  if (hostRequested) return
  hostRequested = true
  hostListeners.forEach((l) => l())
}
export const isWalletHostRequested = () => hostRequested
export function onWalletHostRequested(l: Listener) {
  hostListeners.add(l)
  return () => {
    hostListeners.delete(l)
  }
}

/** Open the wallet modal; loads ConnectKit first if needed. */
export function openWalletModal() {
  requestWalletHost()
  if (openListener) openListener()
  else pendingOpen = true
}

/** Called by WalletHost once ConnectKit is mounted. */
export function registerWalletOpener(l: Listener) {
  openListener = l
  if (pendingOpen) {
    pendingOpen = false
    l()
  }
  return () => {
    if (openListener === l) openListener = null
  }
}

/** Preload the ConnectKit chunk (e.g. on hover) without mounting it. */
export const preloadWalletHost = () => import('./WalletHost')
