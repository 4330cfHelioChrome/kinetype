import { makeText, uid } from './project'
import { renumber } from './bits'
import { hasInk } from './clip'
import { makePath, scalePath } from './curve'
import { curveAt, layerBox, layoutOf } from './render'
import { scaleNodes } from './pen'
import type { Layer, Project, ShapeLayer, TextLayer, Unit } from './types'

/** Turns one text layer into one layer per letter, word or line, each in its present place. */
export function splitText(l: TextLayer, unit: Exclude<Unit, 'layer'>): TextLayer[] {
  const { runs, groups } = layoutOf(l), a = (l.props.rotation * Math.PI) / 180, sx = l.props.scale * l.props.sx, sy = l.props.scale * l.props.sy, curve = curveAt(l, 0)
  return runs[unit].filter((r) => r.text.trim()).map((r) => {
    const g = groups[unit][r.idx[unit]], mid = g.y + g.h / 2
    // On a curve, words and letters become straight pieces turned to its direction; lines keep the curve.
    const bent = unit !== 'line' && curve ? curve.at(g.x + g.w / 2) : null
    const ring = unit === 'line' && l.path?.kind === 'circle'
    const x = (bent ? bent.x - Math.sin(bent.a) * mid : curve ? 0 : g.x + g.w / 2) * sx, y = (bent ? bent.y + Math.cos(bent.a) * mid : ring ? 0 : mid) * sy
    // A line keeps its accents by taking the original text with its asterisks.
    const text = unit === 'line' ? l.text.split('\n')[r.idx.line] : r.accent ? `*${r.text}*` : r.text
    const own = runs.char.filter((c) => (unit === 'char' ? c === r : c.idx[unit] === r.idx[unit])).map((c) => c.idx.char)
    return makeText(text, {
      ...structuredClone(l), bits: structuredClone(renumber(l, (i) => (own.includes(i) ? own.indexOf(i) : null)).bits), id: uid(), row: uid(), name: r.text, text, counter: unit === 'line' ? l.counter : null, align: unit === 'line' && curve ? l.align : 'center', tracks: {},
      path: unit !== 'line' || !l.path ? null : ring ? { ...l.path, radius: l.path.radius + (l.path.inside ? mid : -mid) } : l.path,
      props: { ...l.props, x: Math.round(l.props.x + x * Math.cos(a) - y * Math.sin(a)), y: Math.round(l.props.y + x * Math.sin(a) + y * Math.cos(a)), rotation: l.props.rotation + (bent ? Math.round((bent.a * 1800) / Math.PI) / 10 : 0) },
    })
  })
}

export type AlignTo = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom'
/** Moves a layer so that its bounds touch the edge or the center of the canvas (with a 5% margin). */
export function alignLayer<L extends Layer>(p: Project, l: L, to: AlignTo): L {
  const b = layerBox(l), a = (l.props.rotation * Math.PI) / 180, s = l.props.scale
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => [(x * Math.cos(a) - y * Math.sin(a)) * s, (x * Math.sin(a) + y * Math.cos(a)) * s])
  const axis = to === 'left' || to === 'centerX' || to === 'right' ? 0 : 1, v = pts.map((q) => q[axis]), lo = Math.min(...v), hi = Math.max(...v)
  const half = (axis ? p.height : p.width) / 2, m = Math.min(p.width, p.height) * 0.05
  const at = to === 'left' || to === 'top' ? -half + m - lo : to === 'right' || to === 'bottom' ? half - m - hi : -(lo + hi) / 2
  const prop = axis ? 'y' : 'x', d = Math.round(at) - l.props[prop], keys = l.tracks[prop]
  return { ...l, props: { ...l.props, [prop]: Math.round(at) }, tracks: keys ? { ...l.tracks, [prop]: keys.map((k) => ({ ...k, v: k.v + d })) } : l.tracks }
}

/** Centers the text at the size that fills 90% of the canvas width without leaving its height. */
export function fitText(p: Project, l: TextLayer): TextLayer {
  const b = layerBox(l), k = Math.min((p.width * 0.9) / (b.w * l.props.scale), (p.height * 0.9) / (b.h * l.props.scale))
  return alignLayer(p, { ...l, size: Math.max(1, Math.round(l.size * k)), path: l.path && scalePath(l.path, k) }, 'centerX')
}

/** Shifts layers in order of their start (then from the top of the timeline down) so that each begins `gap` seconds after the previous start, or after its end when gap is null. */
export function sequence(layers: Layer[], gap: number | null): Map<string, { start: number; end: number }> {
  const out = new Map<string, { start: number; end: number }>()
  let t = Math.min(...layers.map((l) => l.start))
  for (const l of [...layers].reverse().sort((a, b) => a.start - b.start)) {
    out.set(l.id, { start: t, end: t + l.end - l.start })
    t += gap ?? l.end - l.start
  }
  return out
}

const TEXT = ['font', 'size', 'weight', 'italic', 'lineHeight', 'accent', 'mark', 'letters'] as const, INK = ['fill', 'stroke', 'strokeWidth'] as const, LINE = ['dash', 'gap', 'march', 'round'] as const
const MOTION = ['in', 'loop', 'out', 'more', 'code', 'blend', 'shadow', 'depth', 'split', 'copies', 'choppy', 'tint'] as const
export type Style = Partial<Omit<TextLayer, 'id' | 'type' | 'props' | 'tracks' | 'text'>>
export function styleOf(l: Layer): Style {
  const keys = [...(l.type === 'text' ? TEXT : []), ...(hasInk(l) ? INK : ['adjust', 'radius'] as const), ...(l.type === 'shape' ? LINE : []), ...MOTION]
  return structuredClone(Object.fromEntries(keys.map((k) => [k, l[k as keyof Layer]])))
}
/** Applies only what the layer can have: a shape takes the colors and motion of a text style. */
export const withStyle = <L extends Layer>(l: L, s: Style): L => ({ ...l, ...structuredClone(Object.fromEntries(Object.entries(s).filter(([k]) => k in l))) })

/** Lays the text along a drawing: it takes over the line and its place. */
export function followDrawing(l: TextLayer, d: ShapeLayer): TextLayer {
  const s = d.props.scale / (l.props.scale || 1), ns = scaleNodes(d.nodes, d.w * s * d.props.sx, d.h * s * d.props.sy), nodes = d.closed && ns.length ? [...ns, ns[0]] : ns
  const { x: _x, y: _y, rotation: _r, ...tracks } = l.tracks
  return { ...l, tracks, path: { ...(l.path ?? makePath('arc', l.size)), kind: 'drawn', nodes, lift: Math.round(l.size * 0.42 + (d.strokeWidth / 2) * s) }, props: { ...l.props, x: d.props.x, y: d.props.y, rotation: d.props.rotation, sx: 1, sy: 1, skew: 0 } }
}

/** Gives the circle the radius at which the text goes around exactly once, with a normal gap where its ends meet. */
export function closeCircle(l: TextLayer): TextLayer {
  if (l.path?.kind !== 'circle') return l
  const w = layoutOf(l).groups.layer[0].w, gap = (/\s$/.test(l.text) ? 0 : l.size * 0.3) + l.props.tracking
  const radius = Math.max(1, Math.round((w + gap) / (Math.PI * 2))), k = radius / l.path.radius
  // Keyframes along the curve are distances, so a full turn has to stay a full turn.
  const along = l.tracks.along?.map((q) => ({ ...q, v: Math.round(q.v * k * 10) / 10 }))
  return { ...l, path: { ...l.path, radius }, tracks: along ? { ...l.tracks, along } : l.tracks }
}
