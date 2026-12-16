// One delegated pointer listener: magnetic pull + cursor glow on primary buttons. Disabled for touch/reduced motion.
import { prefersReduced } from './motion'

export function initInteractions() {
  if (typeof window === 'undefined' || prefersReduced() || !window.matchMedia('(hover: hover)').matches) return
  let el: HTMLElement | null = null
  const reset = () => {
    if (el) {
      el.style.removeProperty('--tx')
      el.style.removeProperty('--ty')
      el.style.setProperty('--glow', '0')
    }
    el = null
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      const t = (e.target as Element | null)?.closest?.('.btn-primary') as HTMLElement | null
      if (t !== el) reset()
      if (!t) return
      el = t
      const r = t.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      t.style.setProperty('--mx', `${x}px`)
      t.style.setProperty('--my', `${y}px`)
      t.style.setProperty('--glow', '1')
      t.style.setProperty('--tx', `${((x / r.width - 0.5) * 6).toFixed(2)}px`)
      t.style.setProperty('--ty', `${((y / r.height - 0.5) * 4).toFixed(2)}px`)
    },
    { passive: true },
  )
  document.addEventListener('pointerleave', reset, true)
}
