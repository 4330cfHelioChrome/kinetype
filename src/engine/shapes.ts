import { sample, scaleNodes } from './pen'
import type { ShapeLayer } from './types'

type Form = Pick<ShapeLayer, 'shape' | 'w' | 'h' | 'points' | 'radius'> & Partial<Pick<ShapeLayer, 'nodes' | 'closed'>>

type Pt = [number, number]
type C2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const arc = (x: number, y: number, r: number, from: number): Pt[] => Array.from({ length: 9 }, (_, i) => { const a = ((from + i * 11.25) * Math.PI) / 180; return [x + Math.cos(a) * r, y + Math.sin(a) * r] })
/** Corners of a shape around its center, or null for rectangles and ellipses, which the canvas can draw itself. */
export function corners(l: Form): Pt[] | null {
  const { shape, w, h } = l, x = w / 2, y = h / 2
  if (shape === 'rect' || shape === 'ellipse' || shape === 'path') return null
  if (shape === 'line') return [[-x, 0], [x, 0]]
  if (shape === 'arrow') { const n = Math.min(w * 0.6, h * 0.9), s = h * 0.2; return [[-x, -s], [x - n, -s], [x - n, -y], [x, 0], [x - n, y], [x - n, s], [-x, s]] }
  if (shape === 'cross') { const a = Math.min(w, h) / 6; return [[-a, -y], [a, -y], [a, -a], [x, -a], [x, a], [a, a], [a, y], [-a, y], [-a, a], [-x, a], [-x, -a], [-a, -a]] }
  if (shape === 'heart') return Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2
    return [(Math.sin(a) ** 3) * x, ((-(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) - 2.5) / 14.5) * y]
  })
  if (shape === 'bubble') {
    const b = y - h * 0.2, r = Math.max(0, Math.min(l.radius, x, (b + y) / 2)), tail = Math.min(w * 0.12, h * 0.25), t = Math.max(-x + r, -x * 0.55)
    return [...arc(-x + r, -y + r, r, 180), ...arc(x - r, -y + r, r, 270), ...arc(x - r, b - r, r, 0), [t + tail, b], [t - tail * 0.4, y], [t, b], ...arc(-x + r, b - r, r, 90)]
  }
  const n = shape === 'triangle' ? 3 : Math.max(3, Math.round(l.points)), star = shape === 'star', steps = star ? n * 2 : n
  return Array.from({ length: steps }, (_, i) => { const a = (i / steps) * Math.PI * 2 - Math.PI / 2, r = star && i % 2 ? 0.45 : 1; return [Math.cos(a) * r * x, Math.sin(a) * r * y] })
}
export const closed = (l: Pick<Form, 'shape' | 'closed'>) => l.shape !== 'line' && !(l.shape === 'path' && !l.closed)

/** Length of the outline. */
export function perimeter(l: Form): number {
  const { w, h } = l, pts = l.shape === 'path' ? sample(scaleNodes(l.nodes ?? [], w, h), !!l.closed) : corners(l)
  if (pts) return pts.reduce((sum, p, i) => (i || (closed(l) && l.shape !== 'path') ? sum + Math.hypot(p[0] - pts.at(i - 1)![0], p[1] - pts.at(i - 1)![1]) : sum), 0)
  if (l.shape === 'rect') return 2 * (w + h) - (8 - 2 * Math.PI) * Math.max(0, Math.min(l.radius, w / 2, h / 2))
  const a = w / 2, b = h / 2, k = ((a - b) / (a + b)) ** 2
  return Math.PI * (a + b) * (1 + (3 * k) / (10 + Math.sqrt(4 - 3 * k)))
}

export function shapePath(ctx: C2D, l: ShapeLayer) {
  const { w, h } = l, pts = corners(l)
  ctx.beginPath()
  if (pts) { pts.forEach(([x, y]) => ctx.lineTo(x, y)); if (closed(l)) ctx.closePath() }
  else if (l.shape === 'path') {
    const ns = scaleNodes(l.nodes, w, h)
    if (ns.length) ctx.moveTo(ns[0].x, ns[0].y)
    for (let i = 1; i < ns.length + (l.closed ? 1 : 0); i++) { const a = ns[i - 1], b = ns[i % ns.length]; ctx.bezierCurveTo(a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y) }
    if (l.closed) ctx.closePath()
  }
  else if (l.shape === 'rect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.max(0, Math.min(l.radius, w / 2, h / 2)))
  // From the top and clockwise, like the hands of a clock.
  else { ctx.ellipse(0, 0, w / 2, h / 2, 0, -Math.PI / 2, Math.PI * 1.5); ctx.closePath() }
}

/** Dash pattern that shows the outline from `start` to `end` (0..1), moved along by `shift` turns. Null shows all of it, false nothing. */
export function trimDash(length: number, start: number, end: number, shift: number, loop: boolean): { dash: number[]; offset: number } | null | false {
  const a = Math.min(1, Math.max(0, start)), part = Math.min(1, Math.max(0, end)) - a
  if (part <= 0) return false
  if (part >= 1 && (loop || !shift)) return null
  return { dash: [length * part, loop ? length * (1 - part) : length * 1000], offset: -(a + shift) * length }
}
