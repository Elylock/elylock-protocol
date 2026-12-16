import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Logo } from './Logo'
import { ConnectButton } from './ConnectButton'
import { Icon } from './icons/Icon'
import { XLogo } from './icons/XLogo'
import { useContractConfig } from '../hooks/useContractConfig'
import { prefetchRoute } from '../routes'
import { X_HANDLE, X_URL } from '../config/constants'
import { AnnouncementBar, GasPill, NetworkPill, PricePill } from './header/HeaderPills'
import { ContractBar } from './header/ContractBar'

const LANDING_LINKS = [
  { to: '/app', label: 'App', end: true },
  { to: '/app/explore', label: 'Explore', end: false },
  { to: '/app/tokens', label: 'Tokens', end: false },
  { to: '/developers', label: 'API', end: false },
  { to: '/docs', label: 'Docs', end: false },
]
const PAGE_LINKS = [
  { to: '/app', label: 'Dashboard', end: true },
  { to: '/app/explore', label: 'Explore', end: false },
  { to: '/app/tokens', label: 'Tokens', end: false },
  { to: '/developers', label: 'API', end: false },
  { to: '/docs', label: 'Docs', end: false },
  { to: '/app/create', label: 'Create', end: false },
]

/** Top bar for the landing page and public pages (certificates, token pages). The app itself uses the sidebar shell. */
export function Navbar() {
  const { pathname } = useLocation()
  const landing = pathname === '/'
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { isOwner } = useContractConfig()

  useEffect(() => {
    setOpen(false)
  }, [pathname])
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  const base = landing ? LANDING_LINKS : PAGE_LINKS
  const links = isOwner ? [...base, { to: '/admin', label: 'Admin', end: false }] : base
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${isActive ? 'bg-white/[0.06] text-ink' : 'text-ink-2 hover:text-ink'}`

  return (
    <>
    {landing && <ContractBar />}
    {!pathname.startsWith('/proof') && <AnnouncementBar />}
    <header className={`sticky top-0 z-40 border-b transition-colors duration-150 ${scrolled || open ? 'border-line bg-bg' : 'border-transparent'}`}>
      <nav aria-label="Primary" className="container-x flex h-16 items-center justify-between gap-4">
        <Logo />

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkCls} onMouseEnter={() => prefetchRoute(l.to)} onFocus={() => prefetchRoute(l.to)}>
              {l.label}
            </NavLink>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <NetworkPill className="hidden md:inline-flex" />
          <GasPill className="hidden xl:inline-flex" />
          <PricePill className="hidden xl:inline-flex" />
          <a
            href={X_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="ElyLock on X"
            title={X_HANDLE}
            className="hidden h-10 w-10 place-items-center rounded-xl border border-line-2 text-ink-2 transition-colors duration-150 hover:border-cyan/40 hover:text-cyan sm:grid"
          >
            <XLogo size={15} />
          </a>
          {landing ? (
            <Link to="/app" className="btn-primary" onMouseEnter={() => prefetchRoute('/app')} onFocus={() => prefetchRoute('/app')}>
              Launch App
            </Link>
          ) : (
            <ConnectButton />
          )}
          <button
            className="grid h-11 w-11 place-items-center rounded-xl border border-line-2 text-ink-2 md:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            <Icon name={open ? 'close' : 'menu'} />
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-line md:hidden">
          <div className="container-x flex flex-col gap-1 py-3">
            <div className="mb-2 flex flex-wrap gap-2"><NetworkPill /><GasPill /><PricePill /></div>
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkCls} onTouchStart={() => prefetchRoute(l.to)}>
                {l.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </header>
    </>
  )
}
