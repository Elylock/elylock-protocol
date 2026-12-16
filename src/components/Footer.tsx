import { Link } from 'react-router-dom'
import { XLogo } from './icons/XLogo'
import { Logo } from './Logo'
import { EXPLORER_URL, explorerAddress } from '../config/chain'
import { ELYLOCK_CONTRACT_ADDRESS, isContractDeployed } from '../contract/config'
import { X_HANDLE, X_URL } from '../config/constants'

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="container-x grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-2">
            Lock or burn any token on Elysium and hand your community a public, on-chain proof link.
          </p>
          <a className="mt-5 inline-flex items-center gap-2 text-sm text-ink-2 hover:text-cyan" href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="ElyLock on X">
            <XLogo size={13} /> {X_HANDLE}
          </a>
        </div>
        <div>
          <div className="label mb-4">Product</div>
          <ul className="space-y-2.5 text-sm text-ink-2">
            <li><Link className="hover:text-cyan" to="/app/create">Create a lock</Link></li>
            <li><Link className="hover:text-cyan" to="/app/explore">Verify a lock</Link></li>
            <li><Link className="hover:text-cyan" to="/app/tokens">Locked tokens</Link></li>
            <li><Link className="hover:text-cyan" to="/app/my-locks">My locks</Link></li>
          </ul>
        </div>
        <div>
          <div className="label mb-4">Resources</div>
          <ul className="space-y-2.5 text-sm text-ink-2">
            <li><Link className="hover:text-cyan" to="/security">Fees &amp; security</Link></li>
            <li><Link className="hover:text-cyan" to="/security#faq">FAQ</Link></li>
            <li><a className="hover:text-cyan" href={EXPLORER_URL} target="_blank" rel="noreferrer">Elysium explorer ↗</a></li>
          </ul>
        </div>
        <div>
          <div className="label mb-4">Trust</div>
          <ul className="space-y-2.5 text-sm text-ink-2">
            <li>
              {isContractDeployed ? (
                <a className="hover:text-cyan" href={explorerAddress(ELYLOCK_CONTRACT_ADDRESS)} target="_blank" rel="noreferrer">Locker contract ↗</a>
              ) : (
                <span className="text-ink-3">Locker contract · soon</span>
              )}
            </li>
            {isContractDeployed && <li><a className="hover:text-cyan" href={`${explorerAddress(ELYLOCK_CONTRACT_ADDRESS)}?tab=contract`} target="_blank" rel="noreferrer">Verified source ↗</a></li>}
            <li><Link className="hover:text-cyan" to="/security#guarantees">What the code guarantees</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-x flex flex-col items-start justify-between gap-2 py-5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-3 sm:flex-row sm:items-center">
          <span className="flex items-center gap-4">© 2026 ELYLOCK, Elysium Chain <Link className="text-ink-3 hover:text-cyan" to="/developers">API</Link></span>
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-mint" /> Elysium · 99901
          </span>
        </div>
      </div>
    </footer>
  )
}
