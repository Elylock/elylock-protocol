/**
 * ElyLock emblem: a castle in brass line art with a shackle over the keep. One stroke weight (1.6 on a 48 grid), round joins,
 * the same family as the UI icon set. Animations: the shackle closes once on mount (stays lifted when `open`), and a thin
 * highlight travels slowly around the outline. Both are CSS (see index.css) and are off under reduced motion.
 */
const CASTLE = 'M9 44V26h3v-3h3v3h2v-6h14v6h2v-3h3v3h3v18z'
const SHACKLE = 'M18 20V14a6 6 0 0 1 12 0v6'

export function ElyMark({ open = false, size = 40, className = '' }: { open?: boolean; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden className={`ely-mark ${className}`} strokeLinecap="round" strokeLinejoin="round">
      <path d={CASTLE} stroke="#C9A96E" strokeWidth={1.6} />
      <path d="M21 44v-8a3 3 0 0 1 6 0v8" stroke="#C9A96E" strokeWidth={1.6} />
      <circle cx={24} cy={31} r={1.2} fill="#C9A96E" />
      <path d={CASTLE} className="ely-shine" stroke="#f3e2b8" strokeWidth={1.6} pathLength={100} />
      <path d={SHACKLE} className={`ely-shackle ${open ? 'is-open' : ''}`} stroke="#C9A96E" strokeWidth={1.6} />
    </svg>
  )
}
