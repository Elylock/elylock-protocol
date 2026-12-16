import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { ConnectButton } from '../components/ConnectButton'
import { Icon, type IconName } from '../components/icons/Icon'
import { XLogo } from '../components/icons/XLogo'
import { RouteErrorBoundary } from '../components/ErrorBoundary'
import { RouteSkeleton } from '../components/PageSkeletons'
import { useContractConfig } from '../hooks/useContractConfig'
import { AnnouncementBar, GasPill, NetworkPill, PricePill } from '../components/header/HeaderPills'
import { EXPLORER_URL, X_HANDLE, X_URL } from '../config/constants'
import { prefetchRoute } from '../routes'

interface Item {
  to: string
  label: string
  icon: IconName
  end?: boolean
}

const MAIN: Item[] = [
  { to: '/app', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/app/explore', label: 'Explore / Verify', icon: 'compass' },
  { to: '/app/tokens', label: 'Locked Tokens', icon: 'coins' },
  { to: '/app/my-locks', label: 'My Locks', icon: 'wallet' },
  { to: '/app/create', label: 'Create', icon: 'plus' },
]

const PRODUCTS: { label: string; icon: IconName; to?: string; badge: 'LIVE' | 'SOON' }[] = [
  { label: 'Token Locks', icon: 'lock', to: '/app/create', badge: 'LIVE' },
  { label: 'Burns', icon: 'flame', to: '/app/create?mode=burn', badge: 'LIVE' },
  { label: 'Vesting', icon: 'clock', to: '/app/vesting', badge: 'LIVE' },
  { label: 'LP Locks', icon: 'layers', badge: 'SOON' },
]

const linkBase =
  'group flex min-h-[44px] items-center gap-3 rounded-xl border-l-2 px-3 py-2 text-sm transition-colors duration-150 sm:min-h-[40px]'

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { isOwner } = useContractConfig()
  const items = isOwner ? [...MAIN, { to: '/admin', label: 'Admin', icon: 'sliders' as IconName }] : MAIN
  return (
    <nav aria-label="Primary" className="flex flex-col gap-1">
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.end}
          onClick={onNavigate}
          onMouseEnter={() => prefetchRoute(i.to)}
          onFocus={() => prefetchRoute(i.to)}
          className={({ isActive }) =>
            `${linkBase} ${isActive ? 'border-cyan bg-white/[0.05] text-ink' : 'border-transparent text-ink-2 hover:bg-white/[0.03] hover:text-ink'}`
          }
        >
          <Icon name={i.icon} size={18} />
          {i.label}
        </NavLink>
      ))}

      <div className="label mb-1 mt-6 px-3">Products</div>
      {PRODUCTS.map((p) => {
        const badge = (
          <span className={`ml-auto rounded-md border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.12em] ${p.badge === 'LIVE' ? 'border-teal/40 text-teal' : 'border-line-2 text-ink-3'}`}>{p.badge}</span>
        )
        return p.to ? (
          <NavLink key={p.label} to={p.to} onClick={onNavigate} className={`${linkBase} border-transparent text-ink-2 hover:bg-white/[0.03] hover:text-ink`}>
            <Icon name={p.icon} size={18} />
            {p.label}
            {badge}
          </NavLink>
        ) : (
          <div key={p.label} aria-disabled="true" className={`${linkBase} cursor-default border-transparent text-ink-3`}>
            <Icon name={p.icon} size={18} />
            {p.label}
            {badge}
          </div>
        )
      })}
    </nav>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open])

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* desktop sidebar */}
      <aside className="hidden border-r border-line lg:block">
        <div className="sticky top-0 flex h-screen flex-col gap-8 overflow-y-auto px-4 py-5">
          <Logo />
          <Nav />
          <div className="mt-auto space-y-3 border-t border-line pt-4 text-xs text-ink-3">
            <div className="flex items-center gap-2 font-mono tracking-[0.12em]"><span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-teal" aria-hidden /> ELYSIUM · 99901</div>
            <div className="flex items-center gap-4">
              <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="ElyLock on X" title={X_HANDLE} className="inline-grid h-9 w-9 place-items-center rounded-xl border border-line-2 text-ink-2 transition-colors duration-150 hover:border-cyan/40 hover:text-cyan">
                <XLogo size={14} />
              </a>
              <a href={EXPLORER_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-ink-2 transition-colors duration-150 hover:text-cyan">
                Explorer <Icon name="external" size={13} />
              </a>
            </div>
          </div>
        </div>
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] animate-rise flex-col gap-6 overflow-y-auto border-r border-line bg-card px-4 py-5 shadow-pop">
            <div className="flex items-center justify-between">
              <Logo />
              <button className="grid h-11 w-11 place-items-center rounded-xl text-ink-2 hover:bg-white/[0.06]" onClick={() => setOpen(false)} aria-label="Close menu">
                <Icon name="close" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2"><NetworkPill /><GasPill /><PricePill /></div>
            <Nav onNavigate={() => setOpen(false)} />
            <div className="mt-auto flex items-center gap-4 border-t border-line pt-4 text-xs">
              <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="ElyLock on X" className="inline-grid h-11 w-11 place-items-center rounded-xl border border-line-2 text-ink-2"><XLogo size={15} /></a>
              <a href={EXPLORER_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-ink-2">Explorer <Icon name="external" size={13} /></a>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <AnnouncementBar />
        <header className="sticky top-0 z-40 border-b border-line bg-bg">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-3 lg:hidden">
              <button className="grid h-11 w-11 place-items-center rounded-xl border border-line-2 text-ink-2" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
                <Icon name="menu" />
              </button>
              <Logo />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <NetworkPill className="hidden sm:inline-flex" />
              <GasPill className="hidden md:inline-flex" />
              <PricePill className="hidden lg:inline-flex" />
              <ConnectButton />
            </div>
          </div>
        </header>

        <main id="main" className="flex-1">
          <RouteErrorBoundary>
            <Suspense fallback={<RouteSkeleton />}>
              <div key={pathname} className="page-enter"><Outlet /></div>
            </Suspense>
          </RouteErrorBoundary>
        </main>

        <footer className="border-t border-line">
          <div className="flex flex-col gap-3 px-4 py-5 text-xs text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span className="font-mono tracking-[0.12em]">ELYSIUM · 99901 · © 2026 ELYLOCK</span>
            <span className="flex items-center gap-4">
              <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="ElyLock on X" className="inline-flex items-center gap-2 text-ink-2 transition-colors duration-150 hover:text-cyan"><XLogo size={12} /> {X_HANDLE}</a>
              <a href={EXPLORER_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-ink-2 transition-colors duration-150 hover:text-cyan">Elysium Explorer <Icon name="external" size={12} /></a>
            </span>
          </div>
        </footer>
      </div>
    </div>
  )
}
