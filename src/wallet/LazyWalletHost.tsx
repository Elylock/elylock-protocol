import { lazy, Suspense, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { isWalletHostRequested, onWalletHostRequested, requestWalletHost } from './walletBus'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { onIdle } from '../routes'

const WalletHost = lazy(() => import('./WalletHost'))

/**
 * Mounts ConnectKit only when needed: on first Connect click, when a wallet is already
 * connected (reconnect), or once the browser is idle after first paint.
 */
export function LazyWalletHost() {
  const [mount, setMount] = useState(isWalletHostRequested())
  const { isConnected } = useAccount()

  useEffect(() => onWalletHostRequested(() => setMount(true)), [])
  useEffect(() => {
    if (isConnected) requestWalletHost()
  }, [isConnected])
  useEffect(() => onIdle(() => requestWalletHost()), [])

  if (!mount) return null
  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        <WalletHost />
      </Suspense>
    </ErrorBoundary>
  )
}
