import { useState, type ReactNode } from 'react'
import { Icon } from '../icons/Icon'
import { XLogo } from '../icons/XLogo'
import { ElyMark } from '../icons/ElyMark'
import { Addr, CopyButton, copyText } from '../ui'
import { Modal } from '../Modal'
import { ExtendLockDialog } from '../ExtendLockDialog'
import { STATUS_META } from '../StatusBadge'
import { explorerAddress, explorerTx } from '../../config/constants'
import { useLock } from '../../hooks/useLock'
import { clockParts, formatDaysNum, formatUtc, shortAddr } from '../../lib/format'
import { useNow } from '../../lib/useNow'
import type { LockStatus } from '../../lib/status'

export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <h2 className="label mb-4">{title}</h2>
      {children}
    </section>
  )
}

const DAY = 86400

/** Progress colour shifts from teal to amber as the unlock date approaches (14 days out to 3 days out). */
export function progressColor(leftSec: number): string {
  const t = Math.min(1, Math.max(0, (14 * DAY - leftSec) / (11 * DAY)))
  return `hsl(${Math.round(168 - t * 126)} ${Math.round(66 + t * 20)}% ${Math.round(52 + t * 4)}%)`
}

/** ElyLock emblem (brass line art): shackle closes once, then stays; lifted when the lock is claimable. */
export function LockIcon({ open = false, size = 40 }: { open?: boolean; size?: number }) {
  return <ElyMark open={open} size={size} />
}

function Unit({ v, label, pad = 2 }: { v: number; label: string; pad?: number }) {
  // Each digit is keyed by its own value: only the digits that change roll in.
  return (
    <div className="min-w-0 flex-1 rounded-xl border border-line bg-black/20 px-1 py-3 text-center">
      <div className="flex justify-center overflow-hidden font-mono text-[26px] font-medium leading-none tabular-nums text-ink sm:text-[28px]">
        {String(v).padStart(pad, '0').split('').map((ch, i) => (
          <span key={`${i}${ch}`} className="digit-roll">{ch}</span>
        ))}
      </div>
      <div className="label mt-2 text-[10px]">{label}</div>
    </div>
  )
}

const Sep = () => <span aria-hidden className="pb-5 font-mono text-lg text-ink-3">:</span>

/** 1. Time left: lock icon, d:h:m:s boxes, elapsed progress. Ticks on its own (the page does not re-render). */
export function StatusPanel({
  status,
  unlockTime,
  issuedAt,
  burnedAt,
}: {
  status: LockStatus
  unlockTime: number
  issuedAt?: number
  burnedAt?: number
}) {
  const now = useNow(1000)
  const meta = STATUS_META[status]
  if (status === 'BURNED') {
    return (
      <Panel title="Status">
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-full border ${meta.border} ${meta.bg} ${meta.text}`}><Icon name="flame" /></span>
          <div>
            <div className={`font-semibold ${meta.text}`}>Permanently burned</div>
            <div className="text-sm text-ink-2">No unlock date. These tokens can never be recovered.</div>
          </div>
        </div>
        {burnedAt ? <p className="mt-4 font-mono text-xs text-ink-3">Burned {formatUtc(burnedAt)}</p> : null}
      </Panel>
    )
  }
  if (status === 'UNLOCKED') {
    return (
      <Panel title="Status">
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-full border ${meta.border} ${meta.bg} ${meta.text}`}><Icon name="check" /></span>
          <div>
            <div className="font-semibold text-ink">Withdrawn by its owner</div>
            <div className="text-sm text-ink-2">Unlock date was {formatUtc(unlockTime)}.</div>
          </div>
        </div>
      </Panel>
    )
  }
  const left = unlockTime - now
  const claimable = status === 'CLAIMABLE' || left <= 0
  const p = clockParts(left)
  const total = issuedAt ? unlockTime - issuedAt : 0
  const pct = claimable ? 100 : total > 0 ? Math.min(100, Math.max(0, ((now - (issuedAt as number)) / total) * 100)) : undefined
  const color = claimable ? '#d9a441' : progressColor(left)
  return (
    <Panel title={claimable ? 'Status' : 'Time left'}>
      <div className="flex flex-col items-center text-center">
        <LockIcon open={claimable} />
        {claimable ? (
          <>
            <div className="mt-2 font-semibold text-amber">Claimable now</div>
            <div className="mt-1 text-sm text-ink-2">The unlock date passed on {formatUtc(unlockTime)}. Only the owner can withdraw.</div>
          </>
        ) : (
          <div role="timer" aria-label={`${p.d} days ${p.h} hours ${p.m} minutes ${p.s} seconds remaining`} className="mt-4 flex w-full items-center gap-1.5">
            <Unit v={p.d} label="days" pad={p.d > 99 ? 3 : 2} />
            <Sep />
            <Unit v={p.h} label="hrs" />
            <Sep />
            <Unit v={p.m} label="mins" />
            <Sep />
            <Unit v={p.s} label="secs" />
          </div>
        )}
      </div>
      {pct !== undefined && (
        <div className="mt-5">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
            <div className="h-full rounded-full transition-[width,background-color] duration-500" style={{ width: `${pct}%`, background: color }} />
          </div>
          <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-3">
            <span>{issuedAt ? `${formatDaysNum(Math.min(now, unlockTime) - issuedAt)} of ${formatDaysNum(total)} days elapsed` : 'elapsed'}</span>
            <span>{pct < 10 ? pct.toFixed(1) : Math.round(pct)}%</span>
          </div>
        </div>
      )}
    </Panel>
  )
}

/** 2. Share this certificate */
export function SharePanel({
  text,
  url,
  onDownload,
  download = 'idle',
  getPng,
  fileName = 'elylock-certificate.png',
  disabled = false,
}: {
  text: string
  url: string
  onDownload?: () => void
  download?: 'idle' | 'busy' | 'error'
  /** renders the certificate PNG (attached to the native share sheet when the browser supports file sharing) */
  getPng?: () => Promise<Blob>
  fileName?: string
  disabled?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [shared, setShared] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [opened, setOpened] = useState<'x' | 'tg' | null>(null)
  const flash = (k: 'x' | 'tg') => {
    setOpened(k)
    window.setTimeout(() => setOpened(null), 1600)
  }
  const x = `https://twitter.com/intent/tweet?text=${encodeURIComponent(`${text}\nProof: ${url}`)}`
  const tg = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`
  const copy = async () => {
    await copyText(url)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }
  const share = async () => {
    if (!text || sharing) return
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean }
    setSharing(true)
    try {
      // 1. native share with the certificate PNG attached
      if (nav.share && nav.canShare && getPng) {
        try {
          const file = new File([await getPng()], fileName, { type: 'image/png' })
          if (nav.canShare({ files: [file] })) {
            await nav.share({ title: 'ElyLock certificate', text, url, files: [file] })
            setShared(true)
            window.setTimeout(() => setShared(false), 1800)
            return
          }
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return // dismissed by the user
          /* render or share failed: fall through to the fallback */
        }
      }
      // 2. fallback (desktop): download the PNG and copy the link
      if (onDownload) {
        onDownload()
        await copy()
      } else {
        await copy()
      }
    } finally {
      setSharing(false)
    }
  }
  return (
    <Panel title="Share this certificate">
      <button type="button" className="btn-primary w-full" onClick={share} disabled={disabled || sharing}>
        <Icon name={shared ? 'check' : 'send'} size={16} className={shared ? 'pop-in' : ''} /> {shared ? 'Shared' : sharing ? 'Preparing…' : 'Share certificate'}
      </button>
      <div className="mt-3 flex items-center gap-1 rounded-xl border border-line-2 bg-black/30 py-1 pl-3 pr-1">
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink-2" title={url}>{url.replace(/^https?:\/\//, '')}</span>
        <button type="button" onClick={copy} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-cyan transition-colors duration-150 hover:bg-cyan/[0.08]">
          <Icon name={copied ? 'check' : 'copy'} size={14} className={copied ? 'pop-in' : ''} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <a href={x} target="_blank" rel="noopener noreferrer" className="btn-ghost px-2" aria-label="Post on X, via ElyLock" onClick={() => flash('x')}>
          {opened === 'x' ? <Icon name="check" size={16} className="pop-in text-teal" /> : <XLogo size={14} />} <span className="text-[13px]">{opened === 'x' ? 'Opened' : 'Post on X'}</span>
        </a>
        <a href={tg} target="_blank" rel="noopener noreferrer" className="btn-ghost px-2" aria-label="Share on Telegram" onClick={() => flash('tg')}>
          {opened === 'tg' ? <Icon name="check" size={16} className="pop-in text-teal" /> : <Icon name="send" size={16} />} <span className="text-[13px]">{opened === 'tg' ? 'Opened' : 'Telegram'}</span>
        </a>
        <button type="button" className="btn-ghost px-2" disabled={!onDownload || download === 'busy'} onClick={onDownload} aria-label="Download certificate as PNG">
          <Icon name="download" size={16} /> <span className="text-[13px]">{download === 'busy' ? 'Preparing' : 'Certificate'}</span>
        </button>
      </div>
      {download === 'error' && <p className="mt-3 text-sm text-ember" role="alert">Couldn&apos;t render the image in this browser. Take a screenshot of the certificate instead.</p>}
    </Panel>
  )
}

function VerifyRow({ k, address }: { k: string; address: string }) {
  return (
    <div className="flex items-center gap-2 py-2.5">
      <Icon name="check" size={16} className="shrink-0 text-teal" />
      <dt className="min-w-0 flex-1 text-sm text-ink-2">{k}</dt>
      <dd className="flex items-center gap-1">
        <span className="font-mono text-[13px] text-ink" title={address}>{shortAddr(address, 6, 4)}</span>
        <CopyButton value={address} label={k.toLowerCase()} />
        <a href={explorerAddress(address)} target="_blank" rel="noopener noreferrer" aria-label={`${k} on the explorer`} className="inline-grid h-9 w-9 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-white/[0.06] hover:text-ink sm:h-7 sm:w-7">
          <Icon name="external" size={14} />
        </a>
      </dd>
    </div>
  )
}

/** 3. Verify on-chain (no third-party scanner is linked: none is verified to support Elysium 99901) */
export function VerifyPanel({ lockContract, token, owner }: { lockContract: string; token: string; owner: string }) {
  return (
    <Panel title="Verify on-chain">
      <dl className="divide-y divide-line">
        <VerifyRow k="Lock contract" address={lockContract} />
        <VerifyRow k="Token" address={token} />
        <VerifyRow k="Lock owner" address={owner} />
      </dl>
      <a
        href={`${explorerAddress(lockContract)}?tab=contract`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 flex items-center gap-2 rounded-xl border border-teal/30 bg-teal/[0.06] px-3 py-2.5 text-sm text-teal transition-colors duration-150 hover:bg-teal/10"
      >
        <Icon name="shield" size={16} />
        <span>Verified source · full match</span>
        <Icon name="external" size={14} className="ml-auto" />
      </a>
      <p className="mt-3 text-xs leading-5 text-ink-3">
        Everything here is read from Elysium. Anyone can verify the owner, token, amount and unlock time on the explorer. You don&apos;t need to trust this site.
      </p>
    </Panel>
  )
}

/** 4. Charts & trading: DexScreener only (chain slug "elysium"); the link is the validated pair URL from its API. */
export function ChartsPanel({ dexUrl }: { dexUrl?: string }) {
  return (
    <Panel title="Charts & trading">
      {dexUrl ? (
        <a href={dexUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost w-full justify-between">
          <span className="inline-flex items-center gap-2"><Icon name="layers" size={16} /> View on DexScreener</span>
          <Icon name="external" size={14} />
        </a>
      ) : (
        <p className="rounded-xl border border-line px-4 py-3 text-sm text-ink-3">No DexScreener pair for this token yet.</p>
      )}
      <p className="mt-3 text-xs leading-5 text-ink-3">Live price on an independent site. ElyLock doesn&apos;t control it.</p>
    </Panel>
  )
}

/** 5. Owner actions: unlock (when claimable), extend (later only), burn (irreversible, confirmed). */
export function OwnerPanel({
  lockId,
  status,
  unlockTime,
  label,
  amountText,
  symbol,
  isOwner,
  onChanged,
}: {
  lockId: bigint
  status: LockStatus
  unlockTime: number
  label: string
  amountText: string
  symbol: string
  isOwner: boolean
  onChanged: () => void
}) {
  const tx = useLock()
  const [extendOpen, setExtendOpen] = useState(false)
  const [burnOpen, setBurnOpen] = useState(false)
  const settled = status === 'BURNED' || status === 'UNLOCKED'
  return (
    <Panel title="Owner actions">
      {settled ? (
        <p className="text-sm text-ink-2">This lock is settled, so no actions are available.</p>
      ) : !isOwner ? (
        <p className="text-sm text-ink-2">Connect the lock owner&apos;s wallet to manage this lock.</p>
      ) : (
        <div className="space-y-2">
          <button
            className="btn-primary w-full"
            disabled={status !== 'CLAIMABLE' || tx.busy}
            title={status === 'CLAIMABLE' ? undefined : 'Available once the unlock date passes'}
            onClick={async () => {
              try {
                await tx.unlock(lockId)
                onChanged()
              } catch {
                /* shown below */
              }
            }}
          >
            {tx.busy && <span className="spin inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />}
            {tx.busy ? (tx.phase === 'wallet' ? 'Confirm in wallet…' : 'Withdrawing…') : <><Icon name="unlock" size={16} /> Unlock {amountText} ${symbol}</>}
          </button>
          <button className="btn-ghost w-full" onClick={() => setExtendOpen(true)}>
            <Icon name="clock" size={16} /> Extend lock (later only)
          </button>
          <button className="btn-ghost w-full border-ember/30 text-ember hover:border-ember/60 hover:bg-ember/[0.06]" onClick={() => setBurnOpen(true)}>
            <Icon name="flame" size={16} /> Burn permanently
          </button>
          {tx.error && <p className="text-sm text-ember" role="alert">{tx.error}</p>}
        </div>
      )}
      <ExtendLockDialog open={extendOpen} onClose={() => setExtendOpen(false)} onDone={onChanged} lockId={lockId} unlockTime={BigInt(unlockTime)} label={label} />
      <Modal open={burnOpen} onClose={() => !tx.busy && setBurnOpen(false)} title="Burn these tokens?" tone="danger" locked={tx.busy}>
        <p className="text-sm leading-6 text-ink-2">
          This sends <b className="text-ink">{amountText} ${symbol}</b> to the dead address <span className="font-mono">0x…dEaD</span>. It is permanent and cannot be undone, and the tokens can never be recovered.
        </p>
        {tx.error && <p className="mt-3 text-sm text-ember" role="alert">{tx.error}</p>}
        <div className="mt-5 flex gap-2">
          <button className="btn-ghost flex-1" disabled={tx.busy} onClick={() => setBurnOpen(false)}>Cancel</button>
          <button
            className="btn-ember flex-1"
            disabled={tx.busy}
            onClick={async () => {
              try {
                await tx.burn(lockId)
                setBurnOpen(false)
                onChanged()
              } catch {
                /* shown above */
              }
            }}
          >
            {tx.busy ? (tx.phase === 'wallet' ? 'Confirm in wallet…' : 'Burning…') : 'Burn permanently'}
          </button>
        </div>
      </Modal>
    </Panel>
  )
}

/** Left column, under the certificate: collapsible on-chain record with every raw value. */
export function RecordPanel({
  lockId,
  lockContract,
  token,
  owner,
  rawAmount,
  decimals,
  decimalsKnown,
  unlockTime,
  createdBlock,
  createdTx,
}: {
  lockId: bigint
  lockContract: string
  token: string
  owner: string
  rawAmount: bigint
  decimals: number
  decimalsKnown: boolean
  unlockTime: number
  createdBlock?: bigint
  createdTx?: string
}) {
  const rows: { k: string; v: string; copy?: boolean; href?: string }[] = [
    { k: 'Lock ID', v: lockId.toString() },
    { k: 'Lock contract', v: lockContract, copy: true, href: explorerAddress(lockContract) },
    { k: 'Token contract', v: token, copy: true, href: explorerAddress(token) },
    { k: 'Lock owner', v: owner, copy: true, href: explorerAddress(owner) },
    { k: 'Raw amount', v: rawAmount.toString(), copy: true },
    { k: 'Token decimals', v: decimalsKnown ? String(decimals) : 'unknown (token did not report)' },
    { k: 'Unlock time (unix)', v: String(unlockTime), copy: true },
    { k: 'Unlock time (UTC)', v: formatUtc(unlockTime) },
    ...(createdBlock !== undefined ? [{ k: 'Created in block', v: createdBlock.toString() }] : []),
    ...(createdTx ? [{ k: 'Creation tx', v: createdTx, copy: true, href: explorerTx(createdTx) }] : []),
  ]
  return (
    <details className="card group mt-4 overflow-hidden">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold text-ink">On-chain record</span>
        <span className="flex items-center gap-2 text-xs text-ink-3">
          <span className="hidden sm:inline">Full addresses, amount and times</span>
          <Icon name="chevron" size={16} className="transition-transform duration-200 group-open:rotate-90" />
        </span>
      </summary>
      <dl className="divide-y divide-line border-t border-line px-5">
        {rows.map((r) => (
          <div key={r.k} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4">
            <dt className="text-xs text-ink-3 sm:w-40">{r.k}</dt>
            <dd className="flex min-w-0 flex-1 items-center gap-1">
              <span className="min-w-0 break-all font-mono text-[12.5px] text-ink">{r.v}</span>
              {r.copy && <CopyButton value={r.v} label={r.k.toLowerCase()} />}
              {r.href && (
                <a href={r.href} target="_blank" rel="noopener noreferrer" aria-label={`${r.k} on the explorer`} className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-white/[0.06] hover:text-ink sm:h-7 sm:w-7">
                  <Icon name="external" size={14} />
                </a>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export { CopyButton, Addr }
