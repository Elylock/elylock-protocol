// Motion helpers. No animation library: CSS + rAF only, so nothing sits on the critical path.
import { useEffect, useRef, useState } from 'react'

export const MOTION = { micro: 140, base: 240, slow: 420, hero: 1100, stagger: 48 } as const

export const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function useReducedMotion(): boolean {
  const [r, setR] = useState(prefersReduced)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const on = () => setR(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return r
}

/**
 * True once the element has been on screen. Never stays false: without IntersectionObserver, or if the observer
 * never fires, a 1.6 s fallback flips it so content/animation can never be withheld permanently.
 */
export function useInView<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(typeof window === 'undefined' || typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (seen || !el) return
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    )
    io.observe(el)
    const t = window.setTimeout(() => setSeen(true), 1600)
    return () => {
      io.disconnect()
      window.clearTimeout(t)
    }
  }, [seen])
  return [ref, seen]
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t))

/** Counts from the previous value to `target` once `active`. Server render / reduced motion: the final value at once. */
export function useCountUp(target: number, opts: { duration?: number; active?: boolean; from?: number } = {}): number {
  const { duration = MOTION.hero, active = true, from = 0 } = opts
  const ssr = typeof window === 'undefined'
  const [v, setV] = useState(ssr || prefersReduced() ? target : from)
  const cur = useRef(v)
  useEffect(() => {
    if (!active) return
    if (prefersReduced() || !Number.isFinite(target)) {
      cur.current = target
      setV(target)
      return
    }
    const a = cur.current
    if (a === target) return
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration)
      const x = a + (target - a) * easeOutExpo(p)
      cur.current = x
      setV(x)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, active, duration])
  return v
}

/**
 * Tweens a list of numbers toward `target` (used to morph chart lines between ranges). When the length changes the
 * current curve is resampled to the new length first, so the line glides instead of jumping. Reduced motion: instant.
 */
export function useMorph(target: number[], ms = 520): number[] {
  const [v, setV] = useState<number[]>(target)
  const cur = useRef<number[]>(target)
  const key = target.join(',')
  useEffect(() => {
    if (prefersReduced() || typeof requestAnimationFrame === 'undefined') {
      cur.current = target
      setV(target)
      return
    }
    const from = resample(cur.current, target.length)
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      const e = 1 - Math.pow(1 - p, 3)
      const next = target.map((y, i) => from[i] + (y - from[i]) * e)
      cur.current = next
      setV(next)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ms])
  return v.length === target.length ? v : target
}

function resample(a: number[], n: number): number[] {
  if (a.length === n || a.length === 0) return a.length === 0 ? Array(n).fill(0) : a
  return Array.from({ length: n }, (_, i) => {
    const x = (i / Math.max(1, n - 1)) * (a.length - 1)
    const lo = Math.floor(x)
    const hi = Math.min(a.length - 1, lo + 1)
    return a[lo] + (a[hi] - a[lo]) * (x - lo)
  })
}
