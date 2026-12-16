import { Icon } from './icons/Icon'

/** Simple prev/next pager with "page x / y"; renders nothing for a single page. */
export function Pager({ page, pages, onChange, className = '' }: { page: number; pages: number; onChange: (p: number) => void; className?: string }) {
  if (pages <= 1) return null
  return (
    <nav aria-label="Pagination" className={`flex items-center justify-center gap-3 ${className}`}>
      <button className="btn-ghost px-3" disabled={page <= 0} onClick={() => onChange(page - 1)} aria-label="Previous page">
        <Icon name="chevron" size={16} className="rotate-180" />
      </button>
      <span className="font-mono text-xs text-ink-2" aria-live="polite">page {page + 1} / {pages}</span>
      <button className="btn-ghost px-3" disabled={page >= pages - 1} onClick={() => onChange(page + 1)} aria-label="Next page">
        <Icon name="chevron" size={16} />
      </button>
    </nav>
  )
}
