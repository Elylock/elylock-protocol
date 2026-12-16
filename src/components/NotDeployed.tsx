import { Icon } from './icons/Icon'
import { isContractDeployed } from '../contract/config'

/** Shown wherever the app would talk to the contract while the address is still the 0x000…000 placeholder. */
export function NotDeployed({ compact = false }: { compact?: boolean }) {
  if (isContractDeployed) return null
  if (compact)
    return (
      <span className="pill border-amber/30 text-amber">
        <span className="h-1.5 w-1.5 animate-pulseDot rounded-full bg-amber" aria-hidden /> Contract coming soon
      </span>
    )
  return (
    <div role="status" className="card flex items-start gap-4 border-amber/25 p-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber/30 text-amber"><Icon name="clock" /></span>
      <div>
        <div className="font-semibold text-amber">Contract not deployed yet</div>
        <p className="mt-1 text-sm leading-6 text-ink-2">
          The ElyLock contract is coming soon to Elysium. Locking, burning and proof lookups go live the moment it is deployed.
        </p>
      </div>
    </div>
  )
}
