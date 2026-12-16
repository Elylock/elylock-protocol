import { Link } from 'react-router-dom'

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`group flex items-center gap-2.5 ${className}`} aria-label="ELYLOCK home">
      <img
        src="/brand/logo-64.png"
        alt=""
        width={32}
        height={32}
        className="h-8 w-8 rounded-lg ring-1 ring-white/10 transition group-hover:ring-cyan/40"
      />
      <span className="font-display text-[17px] font-semibold tracking-[0.12em] text-ink">ELYLOCK</span>
    </Link>
  )
}
