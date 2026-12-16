import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons/Icon'
import { explorerAddress, explorerTx } from '../config/constants'
import { formatAmount, formatShort, shortAddr } from '../lib/format'

/** Copy text; falls back to execCommand where the Clipboard API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.cssText = 'position:fixed;opacity:0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

export function CopyButton({ value, label = 'value', className = '' }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false)
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const onClick = useCallback(async () => {
    if (await copyText(value)) {
      setDone(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setDone(false), 1500)
    }
  }, [value])
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={done ? `Copied ${label}` : `Copy ${label}`}
      title={done ? 'Copied' : `Copy ${label}`}
      className={`inline-grid h-9 w-9 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-white/[0.06] hover:text-ink sm:h-7 sm:w-7 ${done ? 'text-teal' : ''} ${className}`}
    >
      <Icon name={done ? 'check' : 'copy'} size={14} />
      <span className="sr-only" aria-live="polite">{done ? 'Copied' : ''}</span>
    </button>
  )
}

/** 0x1234…abcd with copy + explorer link. Full address in the tooltip and to assistive tech. */
export function Addr({
  address,
  kind = 'address',
  label = 'address',
  copy = true,
  head = 6,
  tail = 4,
  className = '',
}: {
  address: string
  kind?: 'address' | 'tx'
  label?: string
  copy?: boolean
  head?: number
  tail?: number
  className?: string
}) {
  const href = kind === 'tx' ? explorerTx(address) : explorerAddress(address)
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-[13px] ${className}`}>
      <span title={address} aria-label={address} className="text-ink-2">{shortAddr(address, head, tail)}</span>
      {copy && <CopyButton value={address} label={label} />}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${label} on Elysium Explorer`}
        title="Open on Elysium Explorer"
        className="inline-grid h-9 w-9 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-white/[0.06] hover:text-cyan sm:h-7 sm:w-7"
      >
        <Icon name="external" size={14} />
      </a>
    </span>
  )
}

/** Token amount in short form (27.8M) with the exact value as tooltip. */
export function Num({ value, decimals, symbol, className = '' }: { value: bigint; decimals: number; symbol?: string; className?: string }) {
  const exact = `${formatAmount(value, decimals, 18)}${symbol ? ` ${symbol}` : ''}`
  return (
    <span title={exact} className={`tabular-nums ${className}`}>
      {formatShort(value, decimals)}
      {symbol ? <span className="text-ink-2"> {symbol}</span> : null}
    </span>
  )
}

/** Plain integer with thousands separators. */
export const Int = ({ value, className = '' }: { value: number | bigint; className?: string }) => (
  <span className={`tabular-nums ${className}`}>{value.toLocaleString('en-US')}</span>
)

/** Label + value pair used in panels. */
export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="label">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  )
}
