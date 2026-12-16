import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Icon } from './icons/Icon'

interface Props {
  children: ReactNode
  /** Changing this value clears the error (we pass the pathname, so navigating away recovers). */
  resetKey?: string
}
interface State {
  error: Error | null
}

/**
 * Without a boundary, any render/effect error unmounts the whole React tree → blank page.
 * This keeps the surrounding shell (navbar/footer) and shows a branded recovery card instead.
 */
class Boundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ElyLock] UI error caught by boundary:', error, info.componentStack)
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="container-x py-16">
        <div className="card mx-auto max-w-md p-8 text-center">
          <Icon name="alert" size={36} className="mx-auto text-amber" />
          <h1 className="mt-4 text-xl font-semibold">Something went wrong on this page</h1>
          <p className="mt-2 text-sm text-ink-2">
            Your funds are safe: locks live on-chain, not in this page. Reload to try again.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <button className="btn-primary" onClick={() => window.location.reload()}>
              Reload
            </button>
            <a className="btn-ghost" href="/app">
              Dashboard
            </a>
          </div>
          <p className="mt-4 break-words font-mono text-[11px] text-ink-3">{this.state.error.message.slice(0, 160)}</p>
        </div>
      </div>
    )
  }
}

/** Route-aware boundary: resets automatically when the pathname changes. */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <Boundary resetKey={pathname}>{children}</Boundary>
}

export { Boundary as ErrorBoundary }
