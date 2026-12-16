import type { LockStatus } from '../lib/status'

/** Single source for status presentation. Class names are literal so Tailwind keeps them. */
export const STATUS_META: Record<
  LockStatus,
  { label: string; hex: string; text: string; bg: string; border: string; dot: string; bar: string }
> = {
  LOCKED: { label: 'Locked', hex: '#56b39e', text: 'text-teal', bg: 'bg-teal/10', border: 'border-teal/40', dot: 'bg-teal', bar: 'bg-teal' },
  CLAIMABLE: { label: 'Claimable', hex: '#d9a441', text: 'text-amber', bg: 'bg-amber/10', border: 'border-amber/40', dot: 'bg-amber', bar: 'bg-amber' },
  UNLOCKED: { label: 'Unlocked', hex: '#8aa5a0', text: 'text-neutral', bg: 'bg-white/[0.04]', border: 'border-line-2', dot: 'bg-neutral', bar: 'bg-neutral' },
  BURNED: { label: 'Burned', hex: '#d8673a', text: 'text-ember', bg: 'bg-ember/10', border: 'border-ember/40', dot: 'bg-ember', bar: 'bg-ember' },
}

export function StatusBadge({ status, detail, size = 'md' }: { status: LockStatus; detail?: string; size?: 'sm' | 'md' | 'lg' }) {
  const s = STATUS_META[status]
  const pad = size === 'lg' ? 'px-4 py-1.5 text-xs' : size === 'sm' ? 'px-2.5 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]'
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border font-mono font-medium uppercase tracking-[0.14em] ${pad} ${s.text} ${s.bg} ${s.border}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${status === 'LOCKED' ? 'animate-pulseDot' : ''}`} aria-hidden />
      {s.label}
      {detail && <span className="font-normal opacity-75">· {detail}</span>}
    </span>
  )
}
