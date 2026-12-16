import { useState } from 'react'
import { Icon } from '../icons/Icon'
import { copyText } from '../ui'
import { ELYLOCK_TOKEN_CA } from '../../config/constants'

const VALID = /^0x[0-9a-fA-F]{40}$/

/** Full-width $ELYLOCK contract bar. Renders nothing until ELYLOCK_TOKEN_CA is set to a valid address. */
export function ContractBar() {
  const [copied, setCopied] = useState(false)
  const ca = ELYLOCK_TOKEN_CA
  if (!ca || !VALID.test(ca)) return null
  return (
    <div className="border-b border-teal/30 bg-teal/[0.08]">
      <div className="container-x flex items-center gap-3 py-2.5">
        <span className="label shrink-0 text-teal">Contract</span>
        <code className="min-w-0 flex-1 break-all font-mono text-[11px] leading-4 text-ink sm:text-base sm:leading-6 md:text-lg" title={ca}>{ca}</code>
        <button
          type="button"
          onClick={async () => {
            if (await copyText(ca)) {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            }
          }}
          className="btn-ghost shrink-0 border-teal/40 px-4 text-teal"
          aria-label={copied ? 'Contract address copied' : 'Copy contract address'}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} className={copied ? 'pop-in' : ''} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}
