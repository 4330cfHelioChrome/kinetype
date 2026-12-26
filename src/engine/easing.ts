type Fn = (p: number) => number
export type EaseFamily = 'linear' | 'power' | 'expo' | 'back' | 'elastic' | 'bounce' | 'steps' | 'hold' | 'bezier'
export type EaseDir = 'in' | 'out' | 'inOut'
/** An easing with its settings. As text: "back(out,1.7)", "bezier(0.6,0,0.4,1)". */
export interface Ease { family: EaseFamily; dir: EaseDir; v: number[] }
export interface EaseParam { label: string; min: number; max: number; step: number; def: number }

const P = (label: string, min: number, max: number, step: number, def: number): EaseParam => ({ label, min, max, step, def })
export const FAMILIES: Record<EaseFamily, { name: string; dirs: boolean; params: EaseParam[] }> = {
  linear: { name: 'Linear', dirs: false, params: [] },
  power: { name: 'Ease', dirs: true, params: [P('Strength', 1, 10, 0.1, 3)] },
  expo: { name: 'Expo', dirs: true, params: [P('Strength', 1, 20, 0.5, 10)] },
  back: { name: 'Back (overshoot)', dirs: true, params: [P('Overshoot', 0, 8, 0.05, 1.7)] },
  elastic: { name: 'Elastic', dirs: true, params: [P('Swings', 0.5, 12, 0.1, 3.3), P('Damping', 1, 15, 0.1, 6.9)] },
  bounce: { name: 'Bounce', dirs: true, params: [P('Bounces', 1, 8, 1, 3), P('Bounciness', 0.02, 0.9, 0.01, 0.25)] },
  steps: { name: 'Steps', dirs: false, params: [P('Steps', 1, 30, 1, 4)] },
  hold: { name: 'Hold', dirs: false, params: [] },
  bezier: { name: 'Custom curve', dirs: false, params: [P('X1', 0, 1, 0.01, 0.65), P('Y1', -2, 3, 0.01, 0), P('X2', 0, 1, 0.01, 0.35), P('Y2', -2, 3, 0.01, 1)] },
}

/** Short names, used by the presets and by projects saved with version 0.1. */
const NAMED: Record<string, Ease> = {
  easeIn: { family: 'power', dir: 'in', v: [3] }, easeOut: { family: 'power', dir: 'out', v: [3] }, easeInOut: { family: 'power', dir: 'inOut', v: [3] },
  expoOut: { family: 'expo', dir: 'out', v: [10] }, expoInOut: { family: 'expo', dir: 'inOut', v: [10] },
  backOut: { family: 'back', dir: 'out', v: [1.7] }, elasticOut: { family: 'elastic', dir: 'out', v: [3.3, 6.9] }, bounceOut: { family: 'bounce', dir: 'out', v: [3, 0.25] },
}

export function parseEase(text: string): Ease {
  if (NAMED[text]) return NAMED[text]
  const m = /^(\w+)(?:\(([^)]*)\))?$/.exec(text), family = m?.[1] as EaseFamily
  if (!m || !Object.hasOwn(FAMILIES, family)) return { family: 'linear', dir: 'out', v: [] }
  const parts = (m[2] ?? '').split(',').map((s) => s.trim()), f = FAMILIES[family]
  const dir = f.dirs && ['in', 'out', 'inOut'].includes(parts[0]) ? (parts.shift() as EaseDir) : 'out'
  const v = f.params.map((q, i) => { const n = parts[i] ? Number(parts[i]) : NaN; return Number.isFinite(n) ? Math.min(q.max, Math.max(q.min, n)) : q.def })
  return { family, dir, v }
}
export function easeText(e: Ease): string {
  const f = FAMILIES[e.family], parts = [...(f.dirs ? [e.dir] : []), ...e.v]
  return parts.length ? `${e.family}(${parts.join(',')})` : e.family
}

/** Solves a CSS-style cubic Bezier for y at x. x1 and x2 are in 0..1, so x is monotonic and bisection is safe. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Fn {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  return (p) => {
    let lo = 0, hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (at(x1, x2, mid) < p) lo = mid
      else hi = mid
    }
    return at(y1, y2, (lo + hi) / 2)
  }
}

/** A ball dropped from height 1 that keeps the share `h` of its height at every bounce. */
function bounceOut(n: number, h: number): Fn {
  const r = Math.sqrt(h)
  let total = 1
  for (let k = 1; k <= n; k++) total += 2 * r ** k
  return (p) => {
    let t = p * total
    if (t < 1) return t * t
    t -= 1
    for (let k = 1; k <= n; k++) {
      const span = 2 * r ** k
      if (t < span) return 1 - h ** k * 4 * (t / span) * (1 - t / span)
      t -= span
    }
    return 1
  }
}

function build({ family, dir, v }: Ease): Fn {
  if (family === 'linear') return (p) => p
  if (family === 'hold') return () => 0
  if (family === 'steps') return (p) => Math.floor(p * v[0]) / v[0]
  if (family === 'bezier') return bezier(v[0], v[1], v[2], v[3])
  let out: Fn
  if (family === 'power') out = (p) => 1 - (1 - p) ** v[0]
  else if (family === 'expo') out = (p) => (1 - 2 ** (-v[0] * p)) / (1 - 2 ** -v[0])
  else if (family === 'back') out = (p) => 1 + (v[0] + 1) * (p - 1) ** 3 + v[0] * (p - 1) ** 2
  else if (family === 'elastic') {
    const raw: Fn = (p) => 1 - Math.exp(-v[1] * p) * Math.cos(v[0] * 2 * Math.PI * p), rest = 1 - raw(1)
    out = (p) => raw(p) + rest * p
  } else out = bounceOut(Math.round(v[0]), v[1])
  if (dir === 'out') return out
  const into: Fn = (p) => 1 - out(1 - p)
  if (dir === 'in') return into
  return (p) => (p < 0.5 ? into(p * 2) / 2 : 0.5 + out(p * 2 - 1) / 2)
}

const cache = new Map<string, Fn>()
export function easing(text: string): Fn {
  let fn = cache.get(text)
  if (!fn) {
    if (cache.size > 2000) cache.clear()
    const inner = build(parseEase(text))
    fn = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : inner(p))
    cache.set(text, fn)
  }
  return fn
}

/** The easing of the same movement played backwards. */
export function mirrorEase(text: string): string {
  const e = parseEase(text)
  if (e.family === 'bezier') return easeText({ ...e, v: [1 - e.v[2], 1 - e.v[3], 1 - e.v[0], 1 - e.v[1]].map((v) => Number(v.toFixed(3))) })
  return FAMILIES[e.family].dirs && e.dir !== 'inOut' ? easeText({ ...e, dir: e.dir === 'in' ? 'out' : 'in' }) : text
}
