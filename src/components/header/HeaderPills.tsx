import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../icons/Icon'
import { useGas, useHypePrice } from '../../hooks/useHeaderData'

/** Elysium network pill. Logo: Kinetiq's official mark, self-hosted (see THIRD_PARTY_NOTICES.md). */
export function NetworkPill({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-line-2 py-1.5 pl-2 pr-3 font-mono text-xs ${className}`}
      title="Elysium, chain ID 99901"
    >
      <span className="grid h-5 w-5 place-items-center rounded-full bg-[#04181c] ring-1 ring-white/10">
        <img src="/brand/network/elysium-mark.svg" alt="" width={14} height={14} className="h-3.5 w-3.5" />
      </span>
      <span className="text-ink">Elysium</span>
    </span>
  )
}

export function GasPill({ className = '' }: { className?: string }) {
  const { gwei, level } = useGas()
  if (gwei === undefined || !level) return null
  const tone = level === 'Low' ? 'text-teal' : level === 'Normal' ? 'text-ink' : 'text-amber'
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border border-line-2 px-3 py-1.5 font-mono text-xs ${className}`} title={`Gas price ${gwei.toFixed(3)} gwei on Elysium (live eth_gasPrice)`}>
      <Icon name="gas" size={14} className="text-ink-3" />
      <span className="tabular-nums text-ink">{gwei < 10 ? gwei.toFixed(2) : gwei.toFixed(1)} gwei</span>
      <span className={tone}>{level}</span>
    </span>
  )
}

export function PricePill({ className = '' }: { className?: string }) {
  const { data: price } = useHypePrice()
  if (!price) return null // source unreachable: hide, never fake
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border border-line-2 px-3 py-1.5 font-mono text-xs ${className}`} title="HYPE/USD from CoinGecko (free public API)">
      <span className="text-ink-3">HYPE</span>
      <span className="tabular-nums text-ink">${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    </span>
  )
}

const KEY = 'ely:announce:v1'
const read = () => {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Dismissible announcement. Only states what is true today. The dismissal is remembered locally. */
export function AnnouncementBar() {
  const [hidden, setHidden] = useState(read)
  if (hidden) return null
  return (
    <div className="border-b border-teal/20 bg-teal/[0.07]">
      <div className="container-x flex items-center gap-3 py-2 text-[13px]">
        <p className="min-w-0 flex-1 text-ink-2">
          <span className="font-medium text-ink">ElyLock is live on Elysium.</span>{' '}
          <span className="hidden sm:inline">Lock or burn any ERC20 and share a certificate anyone can verify on-chain.</span>
        </p>
        <Link to="/app/create" className="shrink-0 rounded-full border border-teal/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-teal transition-colors duration-150 hover:bg-teal/10">
          Lock a token
        </Link>
        <button
          type="button"
          aria-label="Dismiss announcement"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 transition-colors duration-150 hover:bg-white/[0.06] hover:text-ink"
          onClick={() => {
            try {
              window.localStorage.setItem(KEY, '1')
            } catch {
              /* storage blocked: dismissed for this visit only */
            }
            setHidden(true)
          }}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  )
}
