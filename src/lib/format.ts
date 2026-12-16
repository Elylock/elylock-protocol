import { formatUnits } from 'viem'

export const shortAddr = (a?: string, head = 6, tail = 4) =>
  !a ? '' : a.length <= head + tail ? a : `${a.slice(0, head)}…${a.slice(-tail)}`

/** Human amount with thousands separators, trimming insignificant decimals. */
export function formatAmount(value: bigint, decimals: number, maxFrac = 4): string {
  const s = formatUnits(value, decimals)
  const [int, frac = ''] = s.split('.')
  const intFmt = BigInt(int).toLocaleString('en-US')
  const f = frac.slice(0, maxFrac).replace(/0+$/, '')
  return f ? `${intFmt}.${f}` : intFmt
}

/** Rounded (no decimals) amount — used in share text / titles. */
export function formatAmountRound(value: bigint, decimals: number): string {
  const n = Number(formatUnits(value, decimals))
  if (!Number.isFinite(n)) return formatAmount(value, decimals, 0)
  return Math.round(n).toLocaleString('en-US')
}

export function formatCompact(value: bigint, decimals: number): string {
  const n = Number(formatUnits(value, decimals))
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

/** "Jan 15, 2027, 00:00 UTC" */
export function formatUtc(ts: bigint | number): string {
  const d = new Date(Number(ts) * 1000)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
}

/** "Jan 15, 2027" */
export function formatDateShort(ts: bigint | number): string {
  const d = new Date(Number(ts) * 1000)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
}

/** "47 days 3 hours" / "3 hours 12 min" / "45 sec" */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 sec'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const plural = (n: number, u: string) => `${n} ${u}${n === 1 ? '' : 's'}`
  if (d > 0) return `${plural(d, 'day')} ${plural(h, 'hour')}`
  if (h > 0) return `${plural(h, 'hour')} ${m} min`
  if (m > 0) return `${m} min ${s} sec`
  return `${s} sec`
}

export const nowSec = () => Math.floor(Date.now() / 1000)

/** Parse a decimal string safely into units; returns null on invalid. */
export function safeParseUnits(v: string, decimals: number): bigint | null {
  const t = v.trim()
  if (!t || !/^\d*\.?\d*$/.test(t) || t === '.') return null
  const [i, f = ''] = t.split('.')
  if (f.length > decimals) return null
  try {
    return BigInt(i || '0') * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0')
  } catch {
    return null
  }
}

/** Short form for display: 27,811,170.582 -> "27.8M"; the exact value belongs in a tooltip. */
export function formatShort(value: bigint, decimals: number): string {
  const n = Number(formatUnits(value, decimals))
  if (!Number.isFinite(n)) return formatAmount(value, decimals, 2)
  if (Math.abs(n) >= 1000) return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(n)
}

/** Share of supply as a percentage string, e.g. "2.78%" ("<0.01%" for dust, "" if unknown). */
export function formatPct(part: bigint, total?: bigint): string {
  if (!total || total <= 0n) return ''
  const bp = Number((part * 1_000_000n) / total) / 10_000 // percent with 4 decimals of precision
  if (bp === 0) return '0%'
  if (bp < 0.01) return '<0.01%'
  return `${bp.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: bp < 10 ? 2 : 0 })}%`
}

/** d / h / m / s parts of a duration in seconds (never negative). */
export function clockParts(seconds: number) {
  const t = Math.max(0, Math.floor(seconds))
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 }
}

/** "1.9" / "12" days, for "X of Y days elapsed". */
export function formatDaysNum(seconds: number): string {
  const d = Math.max(0, seconds) / 86400
  return d >= 10 ? Math.round(d).toString() : (Math.round(d * 10) / 10).toString()
}
