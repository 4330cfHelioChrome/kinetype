import { sample, scaleNodes } from './pen'
import type { TextPath } from './types'

/** A place on the curve: position and direction (radians). */
export interface Spot { x: number; y: number; a: number }
export interface Curve {
  /** `s` is the distance along the curve from its anchor. */
  at: (s: number) => Spot
  /** Range worth drawing as a guide. */
  from: number
  to: number
}

/** Walks along a list of points. Beyond the ends the line goes on straight. */
function polyline(pts: [number, number][], anchor: number): Curve {
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = len[len.length - 1], start = total * anchor, n = pts.length
  // Direction at each point, averaged over its neighbors, so letters turn smoothly.
  const dir = pts.map((_, i) => { const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)]; return Math.atan2(q[1] - p[1], q[0] - p[0]) })
  return {
    from: -start, to: total - start,
    at: (s) => {
      const d = s + start
      if (d <= 0 || d >= total) {
        const i = d <= 0 ? 0 : n - 1, rest = d <= 0 ? d : d - total
        return { x: pts[i][0] + Math.cos(dir[i]) * rest, y: pts[i][1] + Math.sin(dir[i]) * rest, a: dir[i] }
      }
      let lo = 0, hi = n - 1
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m }
      const f = (d - len[lo]) / (len[hi] - len[lo] || 1), turn = Math.atan2(Math.sin(dir[hi] - dir[lo]), Math.cos(dir[hi] - dir[lo]))
      return { x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f, y: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f, a: dir[lo] + turn * f }
    },
  }
}

const cache = new Map<string, Curve>()

/** The same curve for text that floats above it. */
export const lifted = (c: Curve, lift = 0): Curve => (lift ? { ...c, at: (s) => { const q = c.at(s); return { x: q.x + Math.sin(q.a) * lift, y: q.y - Math.cos(q.a) * lift, a: q.a } } } : c)

/** `width` is the length of the longest line, `bend` the angle in degrees that an arc covers with it. */
export function curveOf(p: TextPath, bend: number, width: number, align: 'left' | 'center' | 'right'): Curve {
  const half = width / 2, span = align === 'left' ? [0, width] : align === 'right' ? [-width, 0] : [-half, half]
  if (p.kind === 'arc') {
    const turn = (bend * Math.PI) / 180
    if (Math.abs(turn) < 1e-3) return { from: span[0], to: span[1], at: (s) => ({ x: s, y: 0, a: 0 }) }
    const r = width / turn
    return { from: span[0], to: span[1], at: (s) => ({ x: r * Math.sin(s / r), y: r - r * Math.cos(s / r), a: s / r }) }
  }
  if (p.kind === 'circle') {
    // Inside: the text runs along the bottom and faces the center.
    const r = Math.max(1, p.radius) * (p.inside ? -1 : 1), end = Math.PI * Math.abs(r)
    return { from: -end, to: end, at: (s) => ({ x: r * Math.sin(s / r), y: -r * Math.cos(s / r), a: s / r }) }
  }
  const key = JSON.stringify(p.kind === 'wave' ? ['w', p.height, p.length, Math.ceil(width / 500)] : p.kind === 'drawn' ? ['d', p.nodes, align] : ['f', p.points, align])
  let c = cache.get(key)
  if (c) return c
  if (p.kind === 'wave') {
    const L = Math.max(10, p.length), reach = Math.ceil(((Math.ceil(width / 500) * 500) / L) + 1) * L, n = Math.min(4000, Math.ceil((reach * 2) / L) * 48)
    c = polyline(Array.from({ length: n + 1 }, (_, i) => { const x = -reach + (i / n) * reach * 2; return [x, (-p.height / 2) * Math.sin((x / L) * Math.PI * 2)] }), 0.5)
  } else if (p.kind === 'drawn') {
    const pts = sample(p.nodes ?? [], false, 48)
    c = polyline(pts.length > 1 ? pts : [[-1, 0], [1, 0]], align === 'left' ? 0 : align === 'right' ? 1 : 0.5)
  } else {
    const [a, b, d, e] = p.points
    const mix = (t: number, k: 0 | 1) => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * d[k] + t ** 3 * e[k]
    c = polyline(Array.from({ length: 129 }, (_, i) => [mix(i / 128, 0), mix(i / 128, 1)]), align === 'left' ? 0 : align === 'right' ? 1 : 0.5)
  }
  if (cache.size > 300) cache.clear()
  cache.set(key, c)
  return c
}

/** Makes the measures of a path larger or smaller together with its text. */
export const scalePath = (p: TextPath, k: number): TextPath =>
  ({ ...p, radius: p.radius * k, lift: p.lift * k, height: p.height * k, length: p.length * k, points: p.points.map(([x, y]) => [x * k, y * k]) as TextPath['points'], ...(p.nodes && { nodes: scaleNodes(p.nodes, k, k) }) })

export const makePath = (kind: TextPath['kind'], size: number): TextPath =>
  ({ kind, lift: 0, radius: Math.round(size * 2.2), inside: false, height: Math.round(size * 0.9), length: Math.round(size * 6), points: [[-size * 4, size], [-size * 1.5, -size * 2], [size * 1.5, size * 2.5], [size * 4, -size * 0.5]] })
