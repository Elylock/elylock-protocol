import { useEffect, useRef, type ReactNode } from 'react'
import { prefersReduced } from '../lib/motion'

/**
 * Scroll reveal that can never hide content for good: the element is visible by default; only when it starts
 * below the fold does JS mark it pending, and a timer (and the observer) always bring it back.
 */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReduced() || typeof IntersectionObserver === 'undefined') return
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return
    el.style.setProperty('--rd', `${delay}ms`)
    el.dataset.reveal = 'pending'
    let t = 0
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && show(), { rootMargin: '0px 0px -8% 0px' })
    function show() {
      el!.dataset.reveal = 'in'
      io.disconnect()
      window.clearTimeout(t)
    }
    io.observe(el)
    t = window.setTimeout(show, 2200)
    return () => {
      io.disconnect()
      window.clearTimeout(t)
    }
  }, [delay])
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
