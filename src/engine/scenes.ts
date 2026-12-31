import { makeShape, uid } from './project'
import { sample, scaleNodes, toDrawing } from './pen'
import type { Keyframe, Layer, Project, ShapeKind, ShapeLayer } from './types'

export type CoverKind = 'wipe' | 'stripes' | 'iris' | 'flash'
export interface Cover { kind: CoverKind; time: number; duration: number; colors: string[]; /** Direction of the movement in degrees: 0 goes right, 90 down. */ angle: number; shape: ShapeKind }
export const COVERS: [CoverKind, string][] = [['wipe', 'Color wipe'], ['stripes', 'Stripes'], ['iris', 'Growing circle'], ['flash', 'Flash']]
/** Part of the time in which the canvas stays covered, so that no picture shows the change behind it. */
const HOLD = 0.08

/** Shapes that cover the whole canvas at `time` and then set it free again. What changes at that moment is not seen. */
export function makeCover(p: Project, o: Cover): ShapeLayer[] {
  const d = Math.max(0.1, o.duration), half = d / 2, start = Math.max(0, o.time - half), end = o.time + half, n = o.colors.length, row = uid()
  const at = (t: number) => Math.max(0, Math.round((t - start) * 1000) / 1000), hold = Math.max(0.025, HOLD * d)
  const make = (shape: ShapeKind, w: number, h: number, color: string, tracks: ShapeLayer['tracks'], props: Partial<ShapeLayer['props']> = {}): ShapeLayer => {
    const l = makeShape(shape, { name: 'Transition', row, w, h, radius: 0, start, end, pinned: true, fill: { color, color2: null, angle: 90 }, tracks })
    return { ...l, props: { ...l.props, ...props } }
  }
  /** Comes in, stays, and goes, as early and late as `lag` says (0 to 1 of the free time). */
  const keys = (from: number, rest: number, to: number, early: number, late: number): Keyframe[] => {
    const free = half - hold, a = early * free * 0.45, b = late * free * 0.45
    return [{ t: at(start + a), v: from, ease: 'power(inOut,3)' }, { t: at(o.time - hold - (free * 0.45 - a)), v: rest, ease: 'hold' }, { t: at(o.time + hold + b), v: rest, ease: 'power(inOut,3)' }, { t: at(end - (free * 0.45 - b)), v: to, ease: 'linear' }]
      .filter((k, i, all) => !i || k.t > all[i - 1].t + 0.004)
  }
  const share = (i: number, m: number) => (m > 1 ? i / (m - 1) : 0)
  if (o.kind === 'flash') return [make('rect', p.width + 8, p.height + 8, o.colors[0], { opacity: [{ t: 0, v: 0, ease: 'power(in,3)' }, { t: at(o.time - hold), v: 1, ease: 'hold' }, { t: at(o.time + hold), v: 1, ease: 'power(out,2)' }, { t: at(end), v: 0, ease: 'linear' }] })]
  if (o.kind === 'iris') {
    // Large enough to cover the corners also with shapes that are not round.
    const r = Math.hypot(p.width, p.height) * (o.shape === 'ellipse' ? 1.02 : o.shape === 'rect' ? 1.45 : 4), small = Math.min(p.width, p.height) * 0.1
    return o.colors.map((c, i) => make(o.shape, small, small, c, { scale: keys(0, r / small, 0, share(i, n), share(n - 1 - i, n)) }))
  }
  const a = (o.angle * Math.PI) / 180, long = Math.abs(Math.cos(a)) * p.width + Math.abs(Math.sin(a)) * p.height + 8, wide = Math.abs(Math.sin(a)) * p.width + Math.abs(Math.cos(a)) * p.height + 8
  if (o.kind === 'wipe') return o.colors.map((c, i) => {
    const k = keys(-long, 0, long, share(i, n), share(n - 1 - i, n))
    return make('rect', long, wide, c, { x: k.map((q) => ({ ...q, v: q.v * Math.cos(a) })), y: k.map((q) => ({ ...q, v: q.v * Math.sin(a) })) }, { rotation: o.angle })
  })
  const m = Math.max(5, n), each = wide / m
  return Array.from({ length: m }, (_, i) => {
    const off = (i + 0.5) * each - wide / 2, k = keys(-long, 0, long, share(i, m), share(i, m)), cx = -Math.sin(a) * off, cy = Math.cos(a) * off
    return make('rect', long, each + 2, o.colors[i % n], { x: k.map((q) => ({ ...q, v: cx + q.v * Math.cos(a) })), y: k.map((q) => ({ ...q, v: cy + q.v * Math.sin(a) })) }, { x: cx, y: cy, rotation: o.angle })
  })
}
export const addCover = (p: Project, o: Cover): { project: Project; layers: ShapeLayer[] } => {
  const layers = makeCover(p, o)
  return { layers, project: { ...p, layers: [...p.layers, ...layers], duration: Math.max(p.duration, ...layers.map((l) => l.end)) } }
}

/** The outline of a shape in the scene, with the way from its beginning to each point. */
function wayOf(l: ShapeLayer) {
  const d = toDrawing(l), a = (l.props.rotation * Math.PI) / 180, kx = l.props.scale * l.props.sx, ky = l.props.scale * l.props.sy
  const pts = sample(scaleNodes(d.nodes, d.w, d.h), d.closed, 60).map(([x, y]) => [d.props.x + x * kx * Math.cos(a) - y * ky * Math.sin(a), d.props.y + x * kx * Math.sin(a) + y * ky * Math.cos(a)])
  const way = [0]
  for (let i = 1; i < pts.length; i++) way.push(way[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { pts, way, long: way[way.length - 1], closed: d.closed }
}
export interface Follow { start?: number; duration?: number; ease?: string; from?: number; to?: number; turn?: boolean }
/** Keyframes that move a layer along the outline of a shape, at the same pace as a line that draws itself with the same easing. */
export function followShape<L extends Layer>(l: L, shape: ShapeLayer, o: Follow, ease: (t: number) => number): L {
  const { pts, way, long, closed } = wayOf(shape), start = o.start ?? 0, length = o.duration ?? Math.max(0.1, l.end - l.start - start), a = o.from ?? 0, b = o.to ?? 1
  const spot = (share: number) => {
    // A round trip may go around several times.
    const s = (closed ? ((share % 1) + (share % 1 < 0 ? 1 : 0)) || (share ? 1 : 0) : Math.min(1, Math.max(0, share))) * long
    let i = 1
    while (i < way.length - 1 && way[i] < s) i++
    const f = (s - way[i - 1]) / (way[i] - way[i - 1] || 1), [p, q] = [pts[i - 1], pts[i]]
    return { x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, r: (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI }
  }
  const n = Math.min(240, Math.max(2, Math.ceil(length * 30))), x: Keyframe[] = [], y: Keyframe[] = [], rotation: Keyframe[] = []
  for (let i = 0; i <= n; i++) {
    const t = Math.round((start + (i / n) * length) * 1e4) / 1e4, q = spot(a + (b - a) * ease(i / n)), key = (v: number) => ({ t, v: Math.round(v * 100) / 100, ease: 'linear' })
    // The shorter way round, so that the layer does not spin back.
    const last = rotation[i - 1]?.v ?? q.r, r = last + ((((q.r - last) % 360) + 540) % 360) - 180
    x.push(key(q.x)); y.push(key(q.y)); rotation.push(key(r))
  }
  return { ...l, tracks: { ...l.tracks, x, y, ...(o.turn && { rotation }) } }
}
