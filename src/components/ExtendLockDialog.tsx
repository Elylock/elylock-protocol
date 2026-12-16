import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from './Modal'
import { useLock } from '../hooks/useLock'
import { explorerTx } from '../config/chain'
import { formatUtc, nowSec } from '../lib/format'

const DAY = 86400
const MAX_LOCK_DURATION = 36500 * DAY // mirrors ElyLock.MAX_LOCK_DURATION
const isoDay = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10)
/** yyyy-mm-dd → unix seconds at 00:00 UTC */
const dayToUnix = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 1000)

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
  lockId: bigint
  unlockTime: bigint
  label: string
}

/** Push a lock's unlock date later via extendLock(). Never earlier: the earliest pickable day is the day after. */
export function ExtendLockDialog({ open, onClose, onDone, lockId, unlockTime, label }: Props) {
  const tx = useLock()
  const current = Number(unlockTime)
  // Earliest choice: 00:00 UTC of the day after the current unlock day (always strictly later), and in the future.
  const minDay = isoDay(Math.max(current, nowSec()) + DAY)
  const maxDay = isoDay(nowSec() + MAX_LOCK_DURATION - DAY)
  const [day, setDay] = useState(minDay)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (open) {
      setDay(minDay)
      setDone(false)
      tx.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const newTime = day ? dayToUnix(day) : NaN
  const valid = Number.isFinite(newTime) && newTime > current && newTime > nowSec() && newTime <= nowSec() + MAX_LOCK_DURATION
  const error = !day ? 'Pick a date.' : !valid ? (newTime <= current ? 'Must be later than the current unlock date.' : 'Date is out of range.') : undefined

  const submit = async () => {
    if (!valid) return
    try {
      await tx.extend(lockId, BigInt(newTime))
      setDone(true)
      onDone()
    } catch {
      /* shown via tx.error */
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Extend lock #${lockId}`} locked={tx.busy}>
      {done ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-mint/30 bg-mint/10 p-4 text-sm text-mint">
            ✓ Lock extended. New unlock date: <b>{formatUtc(newTime)}</b>
          </div>
          {tx.txHash && (
            <a href={explorerTx(tx.txHash)} target="_blank" rel="noreferrer" className="block text-center font-mono text-xs text-ink-3 hover:text-cyan">
              view transaction ↗
            </a>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Link to={`/proof/${lockId}`} className="btn-ghost">View proof</Link>
            <button className="btn-primary" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {label && <p className="text-ink-2">“{label}”</p>}
          <div className="rounded-xl border border-line bg-black/20 p-3">
            <div className="label">Current unlock</div>
            <div className="mt-1 font-mono text-ink">{formatUtc(current)}</div>
          </div>
          <label className="block">
            <span className="label">New unlock date (00:00 UTC)</span>
            <input
              type="date"
              className="input mt-2"
              min={minDay}
              max={maxDay}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              disabled={tx.busy}
            />
          </label>
          <p className={error ? 'text-ember' : 'text-ink-2'}>
            {error ?? <>Tokens will unlock on <b className="text-ink">{formatUtc(newTime)}</b>.</>}
          </p>
          <p className="text-xs text-ink-3">Extending is one-way: the date can never be moved earlier again. No fee, gas only.</p>
          {tx.error && <p className="rounded-xl border border-ember/30 bg-ember/10 px-3 py-2 text-ember">{tx.error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={onClose} disabled={tx.busy}>Cancel</button>
            <button className="btn-primary" onClick={submit} disabled={!valid || tx.busy}>
              {tx.phase === 'wallet' ? 'Confirm in wallet…' : tx.phase === 'pending' ? 'Extending…' : 'Extend lock'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
