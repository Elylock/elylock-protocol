// Lazily loaded chunk: ConnectKit's provider + modal. Mounted on idle or on the first Connect click.
import { useEffect } from 'react'
import { ConnectKitProvider, useModal } from 'connectkit'
import { registerWalletOpener } from './walletBus'

function Opener() {
  const { setOpen } = useModal()
  useEffect(() => registerWalletOpener(() => setOpen(true)), [setOpen])
  return null
}

export default function WalletHost() {
  return (
    <ConnectKitProvider
      theme="midnight"
      mode="dark"
      customTheme={{
        '--ck-font-family': 'Sora, Inter, system-ui, sans-serif',
        '--ck-accent-color': '#5FB8AE',
        '--ck-accent-text-color': '#021512',
        '--ck-body-background': '#101c1f',
        '--ck-border-radius': '18px',
      }}
      options={{ initialChainId: 99901, enforceSupportedChains: true }}
    >
      <Opener />
    </ConnectKitProvider>
  )
}
