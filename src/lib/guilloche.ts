// Original, procedurally generated guilloche artwork for the certificate (no external artwork).
// A single hypotrochoid is drawn once and re-used rotated (<use>), like a rose-engine pattern; sine bands add the wave field.

const r1 = (n: number) => Math.round(n * 10) / 10

/** Hypotrochoid x=(R-r)cos t + d cos((R-r)/r t), y=(R-r)sin t - d sin((R-r)/r t); closes after `turns` full turns. */
function hypotrochoid(R: number, r: number, d: number, turns: number, perTurn = 72): string {
  const k = (R - r) / r
  const n = turns * perTurn
  let s = ''
  for (let i = 0; i <= n; i++) {
    const t = (i / perTurn) * Math.PI * 2
    const x = (R - r) * Math.cos(t) + d * Math.cos(k * t)
    const y = (R - r) * Math.sin(t) - d * Math.sin(k * t)
    s += `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`
  }
  return `${s}Z`
}

/** Sine band: y = y0 + a sin(2πx/λ + φ) + b sin(2πx/(λ·0.41) + 2φ) */
function wave(x0: number, x1: number, y0: number, a: number, lambda: number, phase: number, b = a * 0.35): string {
  let s = ''
  for (let x = x0, i = 0; x <= x1; x += 8, i++) {
    const y = y0 + a * Math.sin((2 * Math.PI * x) / lambda + phase) + b * Math.sin((2 * Math.PI * x) / (lambda * 0.41) + phase * 2)
    s += `${i ? 'L' : 'M'}${x} ${r1(y)}`
  }
  return s
}

export interface Guilloche {
  /** closed curve around (0,0), radius ~150 */
  rosette: string
  /** how many rotated copies to stamp */
  copies: number
  inner: string
  waves: string[]
}

let cache: Guilloche | undefined
export function guilloche(): Guilloche {
  if (cache) return cache
  cache = {
    rosette: hypotrochoid(150, 36, 62, 6),
    copies: 12,
    inner: hypotrochoid(70, 14, 26, 7, 48),
    waves: Array.from({ length: 11 }, (_, i) => wave(60, 780, 0, 11, 230, i * 0.34)),
  }
  return cache
}
