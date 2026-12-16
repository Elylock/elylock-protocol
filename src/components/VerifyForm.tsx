import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

/** "Verify a lock" — jump to /proof/:lockId by number (accepts "#12", "12" or a full proof URL). */
export function VerifyForm({ autoFocus = false, className = '' }: { autoFocus?: boolean; className?: string }) {
  const [v, setV] = useState('')
  const [err, setErr] = useState('')
  const nav = useNavigate()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const m = v.trim().match(/(\d+)\s*$/)
    if (!m) return setErr('Enter a lock number, e.g. 12')
    setErr('')
    nav(`/proof/${BigInt(m[1]).toString()}`)
  }

  return (
    <form onSubmit={submit} className={className}>
      <div className="flex gap-2 rounded-full border border-line-2 bg-black/40 p-1.5 focus-within:border-cyan/50">
        <span className="pl-3 font-mono text-ink-3 self-center">#</span>
        <input
          autoFocus={autoFocus}
          inputMode="numeric"
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="Lock ID or proof link"
          aria-label="Lock ID"
          className="min-w-0 flex-1 bg-transparent font-mono text-sm text-ink outline-none placeholder:text-ink-3"
        />
        <button className="btn-primary px-4 py-2">Verify</button>
      </div>
      {err && <p className="mt-2 pl-4 text-xs text-ember">{err}</p>}
    </form>
  )
}
