import { useAccount, useSwitchChain } from 'wagmi'
import { ELYSIUM_ADD_CHAIN_PARAMS, elysium } from '../config/chain'
import { shortAddr } from '../lib/format'
import { openWalletModal, preloadWalletHost } from '../wallet/walletBus'

/**
 * Wallet button. Renders instantly from wagmi state; the ConnectKit modal is loaded on demand
 * (see wallet/LazyWalletHost), so pages never wait on wallet UI code to paint.
 */
export function ConnectButton({ size = 'md', label = 'Connect Wallet' }: { size?: 'md' | 'lg'; label?: string }) {
  const { address, chainId, isConnected, isConnecting, isReconnecting } = useAccount()
  const { switchChain, isPending } = useSwitchChain()
  const big = size === 'lg' ? 'px-7 py-3 text-[15px]' : ''

  if (isConnected && chainId !== elysium.id) {
    return (
      <button
        className={`btn-ember ${big}`}
        // If the wallet doesn't know chain 99901 yet, wagmi falls back to wallet_addEthereumChain
        // with THESE params (official RPC + explorer), never a wallet's auto-filled "Elysium".
        onClick={() => switchChain({ chainId: elysium.id, addEthereumChainParameter: ELYSIUM_ADD_CHAIN_PARAMS })}
        disabled={isPending}
      >
        {isPending ? 'Switching…' : 'Switch to Elysium'}
      </button>
    )
  }

  if (isConnected && address) {
    return (
      <button onClick={openWalletModal} onMouseEnter={preloadWalletHost} className={`btn-ghost font-mono ${big}`}>
        <span className="h-2 w-2 rounded-full bg-mint shadow-[0_0_10px_#8ef9e0]" />
        {shortAddr(address)}
      </button>
    )
  }

  return (
    <button
      onClick={openWalletModal}
      onMouseEnter={preloadWalletHost}
      onFocus={preloadWalletHost}
      className={`btn-primary ${big}`}
      disabled={isConnecting || isReconnecting}
    >
      {isConnecting || isReconnecting ? 'Connecting…' : size === 'lg' ? label : (<><span className="sm:hidden">Connect</span><span className="hidden sm:inline">{label}</span></>)}
    </button>
  )
}
