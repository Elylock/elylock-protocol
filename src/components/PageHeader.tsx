import type { ReactNode } from 'react'

/** Consistent page title block: mono kicker, H1, one-line description, optional actions on the right. */
export function PageHeader({ kicker, title, children, actions }: { kicker: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="label">{kicker}</div>
        <h1 className="mt-2 text-[32px] font-semibold leading-10 tracking-tight sm:text-[40px] sm:leading-[48px]">{title}</h1>
        {children ? <p className="mt-2 max-w-2xl text-ink-2">{children}</p> : null}
      </div>
      {actions}
    </div>
  )
}

/** Intentional empty / error panel: icon slot, title, what to do next. */
export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full border border-line-2 text-ink-2">{icon}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children ? <p className="max-w-md text-sm text-ink-2">{children}</p> : null}
      {action}
    </div>
  )
}
