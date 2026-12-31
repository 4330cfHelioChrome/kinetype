import { hasInk, isPicture } from './clip'
import { isLight } from './color'
import type { Copies, Depth, Layer, Mark, ShapeLayer, Split, TextLayer } from './types'

/** Ready effects. Each one sets its own fields, so several can be combined. Sizes follow the size of the layer. */
export interface Effect { id: string; name: string; note: string; textOnly?: boolean; on: (l: Layer) => boolean; set: (l: Layer, unit: number) => object; off: object }

export const unitOf = (l: Layer) => (l.type === 'text' ? l.size : Math.max(20, l.type === 'shape' && l.shape === 'line' ? l.w * 0.2 : Math.min(l.w, l.h) * 0.6))
const inkOf = (l: Layer) => (hasInk(l) ? l.fill?.color ?? l.stroke : '#ffffff')
const r = (v: number) => Math.max(1, Math.round(v))

export const makeDepth = (u: number, o: Partial<Depth> = {}): Depth => ({ size: r(u * 0.12), angle: 45, color: '#e8432e', ...o })
export const makeSplit = (u: number, o: Partial<Split> = {}): Split => ({ size: r(u * 0.03), angle: 0, a: '#ff2a55', b: '#18e0ff', jitter: 0, ...o })
export const makeCopies = (u: number, o: Partial<Copies> = {}): Copies => ({ count: 5, x: 0, y: r(u * 0.2), rotation: 0, radius: 0, scale: 1, fade: 0.7, delay: 0, color: null, outline: false, ...o })
const THICK: Record<Mark['kind'], number> = { highlight: 1.05, box: 1, underline: 0.08, strike: 0.08, circle: 0.05 }
export const makeMark = (kind: Mark['kind'], u: number, o: Partial<Mark> = {}): Mark => ({ kind, color: '#ffd23f', size: THICK[kind], pad: r(u * (kind === 'circle' ? 0.22 : kind === 'underline' || kind === 'strike' ? 0.02 : 0.12)), radius: 0, grow: 0.5, delay: 0.3, words: false, ...o })
/** Light letters need a darker area behind them than the yellow that suits dark ones. */
export const markColor = (kind: Mark['kind'], l: Layer) => ((kind === 'highlight' || kind === 'box') && isLight(inkOf(l)) ? '#e8432e' : '#ffd23f')
const mark = (kind: Mark['kind'], name: string, note: string): Effect => ({ id: kind, name, note, textOnly: true, on: (l) => l.type === 'text' && l.mark?.kind === kind, set: (l, u) => ({ mark: makeMark(kind, u, { color: markColor(kind, l) }) }), off: { mark: null } })

/** As many copies around the center as have room next to each other. */
function ring(l: Layer, u: number): Partial<Copies> {
  const lines = l.type === 'text' ? l.text.split('\n') : [], w = l.type === 'text' ? Math.max(1, ...lines.map((s) => s.length)) * u * 0.6 : l.w, h = l.type === 'text' ? lines.length * u * l.lineHeight : l.h
  const radius = Math.max(u * 1.1 + h / 2, w * 0.3 + h / 2), count = Math.min(12, Math.max(3, Math.floor((2 * Math.PI * radius) / (w * 1.1))))
  return { count, y: 0, rotation: Math.round(3600 / count) / 10, radius: r(radius), fade: 1 }
}

export const EFFECTS: Effect[] = [
  { id: 'block', name: '3D block', note: 'Solid depth behind the letters', on: (l) => !!l.depth && l.depth.size <= unitOf(l) * 0.5, set: (_l, u) => ({ depth: makeDepth(u) }), off: { depth: null } },
  { id: 'long', name: 'Long shadow', note: 'Depth that runs far across', on: (l) => !!l.depth && l.depth.size > unitOf(l) * 0.5, set: (_l, u) => ({ depth: makeDepth(u, { size: r(u * 1.4), color: '#2b3140' }) }), off: { depth: null } },
  { id: 'split', name: 'Color split', note: 'Two colors slip out at the sides', on: (l) => !!l.split && !l.split.jitter, set: (_l, u) => ({ split: makeSplit(u) }), off: { split: null } },
  { id: 'glitch', name: 'Glitch split', note: 'Color split that jumps', on: (l) => !!l.split?.jitter, set: (_l, u) => ({ split: makeSplit(u, { jitter: 1 }) }), off: { split: null } },
  { id: 'echo', name: 'Echo trail', note: 'Late copies that follow every motion', on: (l) => !!l.copies?.delay, set: () => ({ copies: makeCopies(1, { count: 7, y: 0, fade: 0.65, delay: 0.05 }) }), off: { copies: null } },
  { id: 'stack', name: 'Outline stack', note: 'Outlined copies above each other', on: (l) => !!l.copies?.outline && !l.copies.radius, set: (_l, u) => ({ copies: makeCopies(u, { outline: true, y: r(u * 0.24), fade: 0.8 }) }), off: { copies: null } },
  { id: 'radial', name: 'Radial', note: 'Copies around a center', on: (l) => !!l.copies?.radius, set: (l, u) => ({ copies: makeCopies(u, ring(l, u)) }), off: { copies: null } },
  mark('highlight', 'Highlighter', 'A bar behind every line'), mark('box', 'Label', 'One box behind the text'), mark('underline', 'Underline', 'A line that draws itself'), mark('strike', 'Strike through', 'A line through the text'), mark('circle', 'Circled', 'A ring drawn around the text'),
  { id: 'neon', name: 'Neon', note: 'Glow in the color of the layer', on: (l) => !!l.shadow && !l.shadow.x && !l.shadow.y, set: (l, u) => ({ shadow: { color: inkOf(l), blur: r(u * 0.3), x: 0, y: 0 } }), off: { shadow: null } },
  { id: 'drop', name: 'Soft shadow', note: 'Lifts the layer off the background', on: (l) => !!l.shadow && !!(l.shadow.x || l.shadow.y), set: (_l, u) => ({ shadow: { color: '#000000', blur: r(u * 0.15), x: 0, y: r(u * 0.08) } }), off: { shadow: null } },
  { id: 'sticker', name: 'Sticker', note: 'Thick border around the letters', on: (l) => hasInk(l) && l.strokeWidth >= unitOf(l) * 0.05, set: (l, u) => (!hasInk(l) ? {} : { stroke: l.fill && isLight(l.fill.color) ? '#e8432e' : '#ffffff', strokeWidth: r(u * 0.09) }), off: { strokeWidth: 0 } },
  { id: 'choppy', name: 'Stop motion', note: 'Moves in 8 steps a second', on: (l) => l.choppy > 0, set: () => ({ choppy: 8 }), off: { choppy: 0 } },
]
export const canHave = (e: Effect, l: Layer) => (l.type === 'text' ? true : e.textOnly ? false : isPicture(l) ? !['block', 'long', 'split', 'glitch', 'stack', 'sticker'].includes(e.id) : !(e.id === 'sticker' && (l as ShapeLayer).shape === 'line'))
/** Turns an effect on, or off when it is on already. */
export function toggleEffect<L extends Layer>(l: L, e: Effect): L {
  if (!canHave(e, l)) return l
  return { ...l, ...(e.on(l) ? e.off : e.set(l, unitOf(l))) }
}
export const clearEffects = <L extends Layer>(l: L): L => ({ ...l, depth: null, split: null, copies: null, shadow: null, choppy: 0, ...(l.type === 'text' ? { mark: null } satisfies Partial<TextLayer> : {}) })
