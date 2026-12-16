import type { Filter } from '../lib/explorerModel'

const CHIPS: { id: Filter; label: string; dot?: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'LOCKED', label: 'Locked', dot: 'bg-teal' },
  { id: 'SOON', label: 'Unlocking ≤30d', dot: 'bg-teal/50' },
  { id: 'CLAIMABLE', label: 'Claimable', dot: 'bg-amber' },
  { id: 'UNLOCKED', label: 'Unlocked', dot: 'bg-neutral' },
  { id: 'BURNED', label: 'Burned', dot: 'bg-ember' },
]

/** Filter chips with live counts. Horizontally scrollable on small screens (no page overflow). */
export function FilterChips({ value, counts, onChange }: { value: Filter; counts?: Record<Filter, number>; onChange: (f: Filter) => void }) {
  return (
    <div role="group" aria-label="Filter by status" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
      {CHIPS.map((c) => {
        const on = value === c.id
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c.id)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors duration-150 ${
              on ? 'border-cyan/60 bg-cyan/10 text-ink' : 'border-line-2 text-ink-2 hover:border-line-2 hover:bg-white/[0.04] hover:text-ink'
            }`}
          >
            {c.dot ? <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} aria-hidden /> : null}
            {c.label}
            <span className="font-mono text-xs tabular-nums text-ink-3">{counts ? counts[c.id].toLocaleString('en-US') : '–'}</span>
          </button>
        )
      })}
    </div>
  )
}
