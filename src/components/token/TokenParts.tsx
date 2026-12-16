import { Link } from 'react-router-dom'
import { Icon } from '../icons/Icon'
import { StatusBadge, STATUS_META } from '../StatusBadge'
import { TokenLogo } from '../TokenLogo'
import { Addr, Num } from '../ui'
import { formatDateShort, formatDuration, formatPct } from '../../lib/format'
import { cleanLabel } from '../../lib/sanitize'
import type { LockView, TokenAggregate, TokenMeta } from '../../lib/explorerModel'
import { formatUsd, type DexInfo } from '../../lib/dex'

export const pctLabel = (n?: number) => (n === undefined ? '—' : n === 0 ? '0%' : n < 0.01 ? '<0.01%' : `${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: n < 10 ? 2 : 0 })}%`)

/** Horizontal supply bar: locked (teal) then burned (ember). */
export function SupplyBar({ lockedPct = 0, burnedPct = 0, className = '' }: { lockedPct?: number; burnedPct?: number; className?: string }) {
  const l = Math.min(100, Math.max(0, lockedPct))
  const b = Math.min(100 - l, Math.max(0, burnedPct))
  return (
    <div className={`flex h-1.5 overflow-hidden rounded-full bg-white/[0.06] ${className}`} role="img" aria-label={`${pctLabel(lockedPct)} locked, ${pctLabel(burnedPct)} burned`}>
      <div className={STATUS_META.LOCKED.bar} style={{ width: `${l}%` }} />
      <div className={STATUS_META.BURNED.bar} style={{ width: `${b}%` }} />
    </div>
  )
}

/** Donut: locked (teal) and burned (ember) share of total supply. */
export function SupplyRing({ lockedPct, burnedPct, size = 136 }: { lockedPct?: number; burnedPct?: number; size?: number }) {
  const r = 48
  const C = 2 * Math.PI * r
  const l = Math.min(100, Math.max(0, lockedPct ?? 0))
  const b = Math.min(100 - l, Math.max(0, burnedPct ?? 0))
  const arc = (pct: number, offset: number, color: string) => (
    <circle cx={60} cy={60} r={r} fill="none" stroke={color} strokeWidth={10} strokeDasharray={`${(C * pct) / 100} ${C}`} strokeDashoffset={-(C * offset) / 100} transform="rotate(-90 60 60)" strokeLinecap="butt" />
  )
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${pctLabel(lockedPct)} of supply locked, ${pctLabel(burnedPct)} burned`}>
      <circle cx={60} cy={60} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={10} />
      {l > 0 && arc(l, 0, STATUS_META.LOCKED.hex)}
      {b > 0 && arc(b, l, STATUS_META.BURNED.hex)}
      <text x={60} y={62} textAnchor="middle" fontFamily="'JetBrains Mono', monospace" fontWeight={500} fontSize={lockedPct !== undefined && lockedPct >= 10 ? 20 : 17} fill="#eaf6f4">{lockedPct === undefined ? '—' : pctLabel(lockedPct)}</text>
      <text x={60} y={78} textAnchor="middle" fontFamily="'JetBrains Mono', monospace" fontSize={8.5} letterSpacing={1.6} fill="#6a8881">LOCKED</text>
    </svg>
  )
}

/** "ElyLock × $SYMBOL" header used on the token page. */
export function TokenHeader({ address, meta }: { address: string; meta: TokenMeta }) {
  return (
    <header className="flex flex-wrap items-center gap-4">
      <div className="flex items-center">
        <img src="/brand/logo-64.png" alt="" width={48} height={48} className="h-12 w-12 rounded-full ring-1 ring-line-2" />
        <span className="-ml-2 mr-0 inline-grid h-6 w-6 place-items-center rounded-full border border-line-2 bg-bg font-mono text-[11px] text-ink-3" aria-hidden>×</span>
        <TokenLogo address={address} symbol={meta.symbol} size={48} className="-ml-2" />
      </div>
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-[32px] sm:leading-10">
          ElyLock <span className="text-ink-3">×</span> <span className="text-cyan">${meta.symbol}</span>
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-2">
          {meta.name ? <span className="truncate">{meta.name}</span> : null}
          <Addr address={address} label="token contract" head={8} tail={6} />
        </div>
      </div>
    </header>
  )
}

function unlockText(unlockTime: number, now: number) {
  const left = unlockTime - now
  return left <= 0 ? 'now' : left >= 86400 ? `in ${Math.floor(left / 86400)}d` : `in ${formatDuration(left).split(' ').slice(0, 2).join(' ')}`
}

/** Every lock of one token: one row per locker (wallet). Table from md up, stacked cards below. */
export function LockersTable({ views, now }: { views: LockView[]; now: number }) {
  if (views.length === 0) return null
  return (
    <div>
      <div className="hidden overflow-hidden rounded-2xl border border-line md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Wallets that locked this token</caption>
          <thead className="bg-card-2">
            <tr className="label">
              {['Wallet', 'Amount', '% supply', 'Unlock date', 'Status', 'Proof'].map((h) => (
                <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {views.map((l) => (
              <tr key={l.id.toString()} className="transition-colors duration-150 hover:bg-white/[0.02]">
                <td className="px-4 py-3"><Addr address={l.owner} label="wallet" /></td>
                <td className="px-4 py-3 font-mono">{l.meta.decimalsKnown ? <Num value={l.amount} decimals={l.meta.decimals} /> : l.amount.toString()}</td>
                <td className="px-4 py-3 font-mono text-ink-2">{formatPct(l.amount, l.meta.totalSupply) || '—'}</td>
                <td className="px-4 py-3 font-mono text-xs text-ink-2">
                  {l.status === 'BURNED' ? 'n/a' : formatDateShort(l.unlockTime)}
                  {l.status === 'LOCKED' ? <span className="block text-ink-3">{unlockText(l.unlockTime, now)}</span> : null}
                </td>
                <td className="px-4 py-3"><StatusBadge status={l.status} size="sm" /></td>
                <td className="px-4 py-3">
                  <Link to={`/proof/${l.id}`} className="inline-flex items-center gap-1 text-cyan transition-colors duration-150 hover:text-ink">
                    #{l.id.toString()} <Icon name="chevron" size={14} />
                  </Link>
                  {l.label ? <span className="ml-2 text-xs text-ink-3">{cleanLabel(l.label)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {views.map((l) => (
          <li key={l.id.toString()} className="card p-4">
            <div className="flex items-center justify-between gap-3">
              <Addr address={l.owner} label="wallet" />
              <StatusBadge status={l.status} size="sm" />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="label">Amount</dt><dd className="mt-1 font-mono">{l.meta.decimalsKnown ? <Num value={l.amount} decimals={l.meta.decimals} /> : l.amount.toString()}</dd></div>
              <div><dt className="label">% supply</dt><dd className="mt-1 font-mono text-ink-2">{formatPct(l.amount, l.meta.totalSupply) || '—'}</dd></div>
              <div><dt className="label">Unlock</dt><dd className="mt-1 font-mono text-xs text-ink-2">{l.status === 'BURNED' ? 'n/a' : formatDateShort(l.unlockTime)}</dd></div>
              <div><dt className="label">Proof</dt><dd className="mt-1"><Link to={`/proof/${l.id}`} className="text-cyan">#{l.id.toString()}</Link></dd></div>
            </dl>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Directory of tokens with at least one lock or burn. */
export function TokensTable({ rows, now, dex }: { rows: TokenAggregate[]; now: number; dex?: Map<string, DexInfo> }) {
  return (
    <div>
      <div className="hidden overflow-hidden rounded-2xl border border-line md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Tokens locked or burned on ElyLock</caption>
          <thead className="bg-card-2">
            <tr className="label">
              {['Token', 'Market cap', 'Price', 'Total locked', '% supply locked', 'Burned', 'Locks', 'Next unlock'].map((h) => (
                <th key={h} scope="col" className="px-4 py-3 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((a) => (
              <tr key={a.meta.address} className="transition-colors duration-150 hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link to={`/token/${a.meta.address}`} className="flex items-center gap-3">
                    <TokenLogo address={a.meta.address} symbol={a.meta.symbol} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{a.meta.name || `$${a.meta.symbol}`}</span>
                      <span className="font-mono text-xs text-ink-3">${a.meta.symbol}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono tabular-nums">{formatUsd(dex?.get(a.meta.address.toLowerCase())?.marketCap)}</td>
                <td className="px-4 py-3 font-mono tabular-nums text-ink-2">{formatUsd(dex?.get(a.meta.address.toLowerCase())?.priceUsd)}</td>
                <td className="px-4 py-3 font-mono">{a.meta.decimalsKnown ? <Num value={a.lockedAmount} decimals={a.meta.decimals} /> : a.lockedAmount.toString()}</td>
                <td className="px-4 py-3">
                  <div className="w-36"><div className="mb-1.5 font-mono text-xs text-ink-2">{pctLabel(a.lockedPct)}</div><SupplyBar lockedPct={a.lockedPct} burnedPct={a.burnedPct} /></div>
                </td>
                <td className="px-4 py-3 font-mono text-ember">{a.burnedAmount > 0n && a.meta.decimalsKnown ? <Num value={a.burnedAmount} decimals={a.meta.decimals} /> : <span className="text-ink-3">—</span>}</td>
                <td className="px-4 py-3 font-mono">{a.locks}</td>
                <td className="px-4 py-3 font-mono text-xs text-ink-2">{a.nextUnlock ? <>{formatDateShort(a.nextUnlock)}<span className="block text-ink-3">{unlockText(a.nextUnlock, now)}</span></> : <span className="text-ink-3">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
        {rows.map((a) => (
          <li key={a.meta.address} className="card p-4">
            <Link to={`/token/${a.meta.address}`} className="flex items-center gap-3">
              <TokenLogo address={a.meta.address} symbol={a.meta.symbol} size={40} />
              <span className="min-w-0"><span className="block truncate font-semibold text-ink">{a.meta.name || `$${a.meta.symbol}`}</span><span className="font-mono text-xs text-ink-3">${a.meta.symbol}</span></span>
            </Link>
            <div className="mt-3"><div className="mb-1.5 flex justify-between font-mono text-xs text-ink-2"><span>{pctLabel(a.lockedPct)} locked</span><span>{a.locks} lock{a.locks === 1 ? '' : 's'}</span></div><SupplyBar lockedPct={a.lockedPct} burnedPct={a.burnedPct} /></div>
            <div className="mt-3 flex justify-between text-xs text-ink-3"><span>Market cap</span><span className="font-mono text-ink-2">{formatUsd(dex?.get(a.meta.address.toLowerCase())?.marketCap)}</span></div>
            <div className="mt-1 flex justify-between text-xs text-ink-3"><span>Next unlock</span><span className="font-mono text-ink-2">{a.nextUnlock ? formatDateShort(a.nextUnlock) : '—'}</span></div>
          </li>
        ))}
      </ul>
    </div>
  )
}
