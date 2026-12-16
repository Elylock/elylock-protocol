import { useInView, useCountUp } from '../../lib/motion'

/** Animated number: counts up when it scrolls into view and eases to new values. Exact value in the tooltip. */
export function Ticker({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
  format,
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  className?: string
  format?: (n: number) => string
}) {
  const [ref, seen] = useInView<HTMLSpanElement>()
  const v = useCountUp(value, { active: seen })
  const fmt = format ?? ((n: number) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }))
  return (
    <span ref={ref} className={`tabular-nums ${className}`} title={prefix + value.toLocaleString('en-US') + suffix}>
      {prefix}
      {fmt(decimals === 0 && !format ? Math.round(v) : v)}
      {suffix}
    </span>
  )
}
