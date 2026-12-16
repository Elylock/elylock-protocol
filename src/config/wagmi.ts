import { createConfig, fallback, http } from 'wagmi'
import { coinbaseWallet, injected, walletConnect } from 'wagmi/connectors'
import { elysium } from './chain'
import { ELYSIUM_RPC_URLS, SITE_URL } from './constants'

// Optional: set VITE_WALLETCONNECT_PROJECT_ID in .env to enable WalletConnect (mobile wallets).
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? ''

const metadata = {
  name: 'ELYLOCK',
  description: 'The token locker infrastructure of Elysium chain.',
  url: SITE_URL,
  icons: [`${SITE_URL}/brand/logo-512.png`],
}

/**
 * Explicit connector list (instead of ConnectKit's getDefaultConfig) so that:
 *  - the ConnectKit UI library is NOT in the startup bundle (it's lazy-loaded by WalletHost), and
 *  - no unwanted connectors (e.g. Aave Account, which spammed the console) are created.
 * The heavy WalletConnect / Coinbase SDKs are dynamically imported by wagmi only when used.
 */
export const wagmiConfig = createConfig({
  chains: [elysium],
  // Official RPC first; the rest are fallbacks (all verified to report chainId 0x1863d).
  // retryCount/retryDelay: when every endpoint fails once, the whole chain is retried with backoff instead of surfacing an error.
  transports: { [elysium.id]: fallback(ELYSIUM_RPC_URLS.map((url) => http(url, { batch: true, timeout: 12_000 })), { retryCount: 3, retryDelay: 400 }) },
  connectors: [
    injected({ shimDisconnect: true }),
    coinbaseWallet({ appName: metadata.name, appLogoUrl: metadata.icons[0] }),
    ...(walletConnectProjectId ? [walletConnect({ projectId: walletConnectProjectId, metadata, showQrModal: false })] : []),
  ],
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
