import { corners } from './shapes'
import type { PathNode, ShapeLayer } from './types'

type Pt = [number, number]
export const node = (x: number, y: number, o: Partial<PathNode> = {}): PathNode => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0, ...o })
export const scaleNodes = (ns: PathNode[], w: number, h: number): PathNode[] => ns.map((n) => ({ x: n.x * w, y: n.y * h, ix: n.ix * w, iy: n.iy * h, ox: n.ox * w, oy: n.oy * h }))
const straight = (a: PathNode, b: PathNode) => !a.ox && !a.oy && !b.ix && !b.iy

/** Points along a drawing, close enough together to look round. */
export function sample(ns: PathNode[], closed: boolean, steps = 24): Pt[] {
  if (!ns.length) return []
  const out: Pt[] = [[ns[0].x, ns[0].y]]
  for (let i = 0; i < ns.length - (closed ? 0 : 1); i++) {
    const a = ns[i], b = ns[(i + 1) % ns.length], n = straight(a, b) ? 1 : steps
    for (let j = 1; j <= n; j++) {
      const t = j / n, u = 1 - t, mix = (p: number, q: number, r: number, s: number) => u ** 3 * p + 3 * u * u * t * q + 3 * u * t * t * r + t ** 3 * s
      out.push([mix(a.x, a.x + a.ox, b.x + b.ix, b.x), mix(a.y, a.y + a.oy, b.y + b.iy, b.y)])
    }
  }
  return out
}
export function boundsOf(ns: PathNode[], closed: boolean) {
  const p = sample(ns, closed), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Leaves out points that lie within `tol` of the line between their neighbors. */
function thin(p: Pt[], tol: number): Pt[] {
  if (p.length < 3) return p
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy)
  let far = 0, at = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = len ? Math.abs((p[i][0] - a[0]) * dy - (p[i][1] - a[1]) * dx) / len : Math.hypot(p[i][0] - a[0], p[i][1] - a[1])
    if (d > far) { far = d; at = i }
  }
  return far <= tol ? [a, b] : [...thin(p.slice(0, at + 1), tol).slice(0, -1), ...thin(p.slice(at), tol)]
}
/** Turns a line drawn by hand into a few points with handles. Sharp turns stay sharp. */
export function smooth(raw: Pt[], closed: boolean, tol: number): PathNode[] {
  let p = thin(raw, tol)
  if (closed && p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < tol * 8) p = p.slice(0, -1)
  const n = p.length
  return p.map(([x, y], i) => {
    const a = p[i - 1] ?? (closed ? p[n - 1] : null), b = p[i + 1] ?? (closed ? p[0] : null)
    if (!a || !b) return node(x, y)
    const la = Math.hypot(x - a[0], y - a[1]), lb = Math.hypot(b[0] - x, b[1] - y), cos = ((x - a[0]) * (b[0] - x) + (y - a[1]) * (b[1] - y)) / (la * lb || 1)
    if (cos < 0.2) return node(x, y)
    const tx = b[0] - a[0], ty = b[1] - a[1], t = Math.hypot(tx, ty) || 1
    return node(x, y, { ix: (-tx / t) * la / 3, iy: (-ty / t) * la / 3, ox: (tx / t) * lb / 3, oy: (ty / t) * lb / 3 })
  })
}

const K = 0.5523
/** Any shape as a drawing of the same size, so that its points can be moved. */
export function toDrawing(l: ShapeLayer): ShapeLayer {
  if (l.shape === 'path') return l
  const w = Math.max(1, l.w), h = Math.max(1, l.h)
  let ns: PathNode[]
  if (l.shape === 'ellipse') ns = [node(0, -0.5, { ix: -K / 2, ox: K / 2 }), node(0.5, 0, { iy: -K / 2, oy: K / 2 }), node(0, 0.5, { ix: K / 2, ox: -K / 2 }), node(-0.5, 0, { iy: K / 2, oy: -K / 2 })]
  else if (l.shape === 'rect') {
    const r = Math.max(0, Math.min(l.radius, w / 2, h / 2)), x = r / w, y = r / h, kx = x * K, ky = y * K
    ns = r ? [node(-0.5 + x, -0.5, { ix: -kx }), node(0.5 - x, -0.5, { ox: kx }), node(0.5, -0.5 + y, { iy: -ky }), node(0.5, 0.5 - y, { oy: ky }), node(0.5 - x, 0.5, { ix: kx }), node(-0.5 + x, 0.5, { ox: -kx }), node(-0.5, 0.5 - y, { iy: ky }), node(-0.5, -0.5 + y, { oy: -ky })]
      : [node(-0.5, -0.5), node(0.5, -0.5), node(0.5, 0.5), node(-0.5, 0.5)]
  } else {
    const pts = corners(l)!
    // These two are drawn from many short sides, which would be hard to edit.
    ns = scaleNodes(l.shape === 'heart' || l.shape === 'bubble' ? smooth(pts, true, Math.min(w, h) * 0.004) : pts.map(([x, y]) => node(x, y)), 1 / w, 1 / h)
  }
  return refit({ ...l, shape: 'path', nodes: ns, closed: l.shape !== 'line', w, h, fill: l.shape === 'line' ? null : l.fill })
}

/** Makes the box of a drawing fit its points again. What is seen stays in place. */
export function refit(l: ShapeLayer): ShapeLayer {
  if (l.shape !== 'path' || !l.nodes.length || l.tracks.w || l.tracks.h) return l
  const px = scaleNodes(l.nodes, l.w, l.h), b = boundsOf(px, l.closed), w = Math.max(1, b.w), h = Math.max(1, b.h), cx = b.x + b.w / 2, cy = b.y + b.h / 2
  const nodes = scaleNodes(px.map((n) => ({ ...n, x: n.x - cx, y: n.y - cy })), 1 / w, 1 / h), q = l.props, a = (q.rotation * Math.PI) / 180
  const my = cy * q.sy, mx = cx * q.sx - Math.tan((q.skew * Math.PI) / 180) * my
  const dx = (mx * Math.cos(a) - my * Math.sin(a)) * q.scale, dy = (mx * Math.sin(a) + my * Math.cos(a)) * q.scale, tracks = { ...l.tracks }
  for (const [p, d] of [['x', dx], ['y', dy]] as const) if (tracks[p]) tracks[p] = tracks[p]!.map((k) => ({ ...k, v: k.v + d }))
  return { ...l, w, h, nodes, tracks, props: { ...q, x: q.x + dx, y: q.y + dy } }
}
