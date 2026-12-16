import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useBlockscoutToken } from '../hooks/useBlockscoutToken'
import { useDexToken } from '../hooks/useDex'
import { cleanSymbol } from '../lib/sanitize'

/** Deterministic hue from the symbol, so the same token always gets the same monogram. */
export function symbolHue(symbol: string): number {
  let h = 0
  for (const ch of symbol.toUpperCase()) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

export function monogramColors(symbol: string) {
  const h = symbolHue(symbol)
  // Muted, low-saturation tint per symbol; the ring is always brass so every monogram reads as part of one family.
  return {
    bg: `hsl(${h} 22% 16%)`,
    bg2: `hsl(${h} 30% 25%)`,
    bgDark: `hsl(${h} 26% 9%)`,
    fg: `hsl(${h} 42% 76%)`,
    ring: `hsl(${h} 20% 30%)`,
    ring2: '#C9A96E',
  }
}

export const monogramText = (symbol: string) => Array.from(cleanSymbol(symbol)).slice(0, 2).join('').toUpperCase()

/** Our own same-origin resolver (functions/api/token-logo/[address].ts): 200 image or 404. */
export const logoProxyUrl = (address: string) => `/api/token-logo/${address.toLowerCase()}`

/**
 * Asks our resolver for a token logo. 200 + image/* resolves the URL (the browser keeps the bytes, so the <img> that
 * follows is instant); 204 means "no logo anywhere" and resolves null; anything else (timeout, network) throws so the
 * query is retried later instead of being cached as a miss. The first resolve of a new token can take several seconds.
 */
async function probeImage(url: string): Promise<string | null> {
  const ctl = new AbortController()
  const timer = window.setTimeout(() => ctl.abort(), 25_000)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (r.status === 204) return null
    if (r.ok && /^image\//.test(r.headers.get('content-type') ?? '')) return url
    throw new Error('logo resolver: unexpected response ' + r.status)
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * Token icon, in order: explorer icon (when enabled), our server-side resolver (owner override, verified launchpad sources,
 * DexScreener, on-chain metadata; probed, cached per token), DexScreener info.imageUrl from the client lookup.
 * Otherwise `data` is undefined and callers draw the monogram. No other hosts are ever used.
 */
export function useTokenLogoUrl(address?: string) {
  const q = useBlockscoutToken(address)
  const dex = useDexToken(address)
  const proxy = useQuery({
    queryKey: ['logoProxy', address?.toLowerCase()],
    enabled: !!address,
    // A miss is re-checked after 24 h (the resolver's own miss TTL); a hit is kept for the whole session.
    staleTime: 24 * 60 * 60_000,
    gcTime: 48 * 60 * 60_000,
    retry: 1,
    retryDelay: 4000,
    queryFn: () => probeImage(logoProxyUrl(address!)),
  })
  return { ...q, data: q.data?.iconUrl ?? proxy.data ?? dex.data?.imageUrl ?? undefined }
}

export function TokenLogo({ address, symbol, size = 40, className = '' }: { address?: string; symbol: string; size?: number; className?: string }) {
  const { data: url } = useTokenLogoUrl(address)
  const [broken, setBroken] = useState(false)
  const c = monogramColors(symbol)
  const style = { width: size, height: size }
  if (url && !broken) {
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        style={style}
        className={`shrink-0 rounded-full bg-card-2 object-cover ${className}`}
      />
    )
  }
  return (
    <span
      aria-hidden
      style={{
        ...style,
        background: `radial-gradient(circle at 30% 22%, ${c.bg2}, ${c.bg} 55%, ${c.bgDark})`,
        color: c.fg,
        boxShadow: `inset 0 0 0 1.25px ${c.ring2}, inset 0 -${Math.round(size * 0.14)}px ${Math.round(size * 0.22)}px rgba(0,0,0,.35), 0 0 0 1px ${c.ring}`,
        textShadow: '0 1px 2px rgba(0,0,0,.5)',
        fontSize: Math.round(size * 0.36),
      }}
      className={`inline-grid shrink-0 place-items-center rounded-full font-mono font-semibold ${className}`}
    >
      {monogramText(symbol)}
    </span>
  )
}
