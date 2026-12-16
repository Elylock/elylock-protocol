import type { ScheduleStatus } from '../../lib/vestingModel'

/** Class names are literal so Tailwind keeps them. Same visual language as StatusBadge. */
const META: Record<ScheduleStatus, { label: string; text: string; bg: string; border: string; dot: string }> = {
  pending: { label: 'Pending', text: 'text-amber', bg: 'bg-amber/10', border: 'border-amber/40', dot: 'bg-amber' },
  active: { label: 'Active', text: 'text-teal', bg: 'bg-teal/10', border: 'border-teal/40', dot: 'bg-teal' },
  completed: { label: 'Completed', text: 'text-neutral', bg: 'bg-white/[0.04]', border: 'border-line-2', dot: 'bg-neutral' },
  revoked: { label: 'Revoked', text: 'text-ember', bg: 'bg-ember/10', border: 'border-ember/40', dot: 'bg-ember' },
}

export function VestingStatusBadge({ status }: { status: ScheduleStatus }) {
  const s = META[status]
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] ${s.text} ${s.bg} ${s.border}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${status === 'active' ? 'animate-pulseDot' : ''}`} aria-hidden />
      {s.label}
    </span>
  )
}

export function RoleBadge({ creator, beneficiary }: { creator: boolean; beneficiary: boolean }) {
  const label = creator && beneficiary ? 'Creator + Beneficiary' : creator ? 'Creator' : 'Beneficiary'
  return <span className="rounded-md border border-line-2 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">{label}</span>
}
