type Fn = (p: number) => number

const bounceOut: Fn = (p) => {
  const n = 7.5625, d = 2.75
  if (p < 1 / d) return n * p * p
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375
  return n * (p -= 2.625 / d) * p + 0.984375
}

export const EASINGS: Record<string, Fn> = {
  linear: (p) => p,
  hold: (p) => (p < 1 ? 0 : 1),
  easeIn: (p) => p ** 3,
  easeOut: (p) => 1 - (1 - p) ** 3,
  easeInOut: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  expoOut: (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)),
  expoInOut: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? 2 ** (20 * p - 10) / 2 : (2 - 2 ** (-20 * p + 10)) / 2),
  backOut: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  elasticOut: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounceOut,
}

export const EASING_LABELS: Record<string, string> = {
  linear: 'Linear', hold: 'Hold', easeIn: 'Ease in', easeOut: 'Ease out', easeInOut: 'Ease in-out', expoOut: 'Expo out',
  expoInOut: 'Expo in-out', backOut: 'Back (overshoot)', elasticOut: 'Elastic', bounceOut: 'Bounce',
}

/** Solves a CSS-style cubic Bezier for y at x. x1 and x2 are in 0..1, so x is monotonic and bisection is safe. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Fn {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    let lo = 0, hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (at(x1, x2, mid) < p) lo = mid
      else hi = mid
    }
    return at(y1, y2, (lo + hi) / 2)
  }
}

export function parseBezier(ease: string): [number, number, number, number] | null {
  const m = /^bezier\(([^)]+)\)$/.exec(ease)
  if (!m) return null
  const v = m[1].split(',').map(Number)
  if (v.length !== 4 || v.some((n) => !Number.isFinite(n))) return null
  return [Math.min(1, Math.max(0, v[0])), v[1], Math.min(1, Math.max(0, v[2])), v[3]]
}

const cache = new Map<string, Fn>()
export function easing(name: string): Fn {
  if (EASINGS[name]) return EASINGS[name]
  let fn = cache.get(name)
  if (!fn) {
    const b = parseBezier(name)
    fn = b ? bezier(...b) : EASINGS.linear
    cache.set(name, fn)
  }
  return fn
}
