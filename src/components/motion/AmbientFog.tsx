import { useEffect } from 'react'

/** Slow drifting teal light. Transform-only (GPU), paused while the tab is hidden, static under reduced motion. */
export function AmbientFog({ local = false }: { local?: boolean }) {
  useEffect(() => {
    if (local) return
    const on = () => document.documentElement.classList.toggle('tab-hidden', document.hidden)
    document.addEventListener('visibilitychange', on)
    on()
    return () => document.removeEventListener('visibilitychange', on)
  }, [local])
  return (
    <div aria-hidden className={local ? 'fog fog-local' : 'fog'}>
      <i style={{ left: '-10%', top: '-5%' }} />
      <i style={{ right: '-15%', top: '35%', animationDuration: '64s', animationDirection: 'alternate-reverse' }} />
      {!local && <i style={{ left: '20%', bottom: '-25%', animationDuration: '80s' }} />}
    </div>
  )
}
