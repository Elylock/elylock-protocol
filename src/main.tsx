import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { wagmiConfig } from './config/wagmi'
import { LazyWalletHost } from './wallet/LazyWalletHost'
import App from './App'
import './index.css'
import { initInteractions } from './lib/interactions'

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 2 } },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        {/* ConnectKit UI: loaded lazily, never blocks first paint. */}
        <LazyWalletHost />
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
)

window.setTimeout(initInteractions, 0)
