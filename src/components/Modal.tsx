import { useEffect, useRef, type ReactNode } from 'react'

/** Minimal accessible dialog: Esc / backdrop close (unless `locked`), focus moves into the dialog. */
export function Modal({
  open,
  onClose,
  title,
  children,
  locked = false,
  tone = 'default',
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  locked?: boolean
  tone?: 'default' | 'danger'
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !locked) onClose()
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [open, locked, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !locked && onClose()} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card relative w-full max-w-md animate-rise p-6 shadow-2xl ${tone === 'danger' ? 'border-ember/40' : 'border-cyan/25'}`}
      >
        <h2 className={`text-lg font-semibold ${tone === 'danger' ? 'text-ember' : ''}`}>{title}</h2>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  )
}
