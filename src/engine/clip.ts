import { makeVideo } from './project'
import { makeAnim } from './presets'
import { propAt } from './keyframes'
import type { Adjust, Crop, ImageLayer, Layer, Project, ShapeLayer, TextLayer, VideoLayer } from './types'

/** Everything about cutting: which moment of a video belongs to which moment of the project. Nothing here touches files. */

export const isPicture = (l: Layer): l is ImageLayer | VideoLayer => l.type === 'image' || l.type === 'video'
export const hasInk = (l: Layer): l is TextLayer | ShapeLayer => l.type === 'text' || l.type === 'shape'
export const isSound = (l: Layer): boolean => l.type === 'video' && l.soundOnly

export const MIN_SPEED = 0.1, MAX_SPEED = 10
/** Shortest layer in seconds. */
const LEAST = 0.05
const limit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Second of the file that is shown `t` seconds after the start of the layer. Before and after the file its first and last picture stay. */
export function sourceAt(l: VideoLayer, t: number): number {
  const at = l.reverse ? l.trim + (l.end - l.start - t) * l.speed : l.trim + t * l.speed
  return limit(at, 0, Math.max(0, l.length))
}
/** The part of the file that the layer uses. */
export const usedPart = (l: VideoLayer) => { const from = limit(l.trim, 0, l.length); return { from, to: limit(l.trim + (l.end - l.start) * l.speed, from, l.length) } }
/** How loud the clip is `t` seconds after its start, with its fades. */
export function volumeAt(l: VideoLayer, t: number): number {
  const len = l.end - l.start
  if (l.muted || !l.visible || !l.speed || t < 0 || t >= len) return 0
  return Math.max(0, propAt<string>(l, 'volume', t)) * (l.fadeIn > 0 ? Math.min(1, t / l.fadeIn) : 1) * (l.fadeOut > 0 ? Math.min(1, (len - t) / l.fadeOut) : 1)
}

/** Moves the left edge. Keyframes and pictures stay where they are on the timeline. A video does not begin before its file does. */
export function cutLeft<L extends Layer>(l: L, to: number): L {
  let start = limit(to, 0, l.end - LEAST)
  if (l.type === 'video' && l.speed > 0) start = Math.max(start, l.reverse ? l.end - (l.length - l.trim) / l.speed : l.start - l.trim / l.speed)
  const d = start - l.start
  if (!d) return l
  const tracks = Object.fromEntries(Object.entries(l.tracks).map(([n, ks]) => [n, (ks ?? []).map((q) => ({ ...q, t: q.t - d }))]))
  return { ...l, start, tracks, ...(l.type === 'video' && !l.reverse && { trim: Math.max(0, l.trim + d * l.speed) }) }
}
/** Moves the right edge. A video does not go on after its file ends. */
export function cutRight<L extends Layer>(l: L, to: number): L {
  let end = Math.max(l.start + LEAST, to)
  if (l.type === 'video' && l.speed > 0) end = Math.min(end, l.reverse ? l.end + l.trim / l.speed : l.start + (l.length - l.trim) / l.speed)
  if (end === l.end) return l
  return { ...l, end, ...(l.type === 'video' && l.reverse && { trim: Math.max(0, l.trim - (end - l.end) * l.speed) }) }
}
/** What changes in the two halves of a clip that is split `off` seconds after its start. */
export const halves = (l: VideoLayer, off: number): [Partial<VideoLayer>, Partial<VideoLayer>] => l.reverse
  ? [{ trim: l.trim + (l.end - l.start - off) * l.speed, fadeOut: 0 }, { fadeIn: 0 }]
  : [{ fadeOut: 0 }, { trim: l.trim + off * l.speed, fadeIn: 0 }]

/** Another speed for the same part of the file, so the clip gets longer or shorter. Its keyframes keep their picture. */
export function withSpeed(l: VideoLayer, speed: number): VideoLayer {
  const next = limit(speed, MIN_SPEED, MAX_SPEED)
  if (!l.speed || next === l.speed) return l
  const k = l.speed / next
  return { ...l, speed: next, end: l.start + Math.max(LEAST, (l.end - l.start) * k), tracks: Object.fromEntries(Object.entries(l.tracks).map(([n, ks]) => [n, (ks ?? []).map((q) => ({ ...q, t: q.t * k }))])) }
}

/** Moves the layers of a row that start at `from` or later. */
const shift = (layers: Layer[], row: string, from: number, d: number, skip: string[] = []): Layer[] => layers.map((l) => (l.row === row && !skip.includes(l.id) && l.start >= from - 0.01 ? { ...l, start: Math.max(0, l.start + d), end: Math.max(0, l.start + d) + l.end - l.start } : l))
const grow = (p: Project): Project => { const end = Math.max(0, ...p.layers.map((l) => l.end)); return end > p.duration ? { ...p, duration: end } : p }

/** Changes clips, and moves what follows in the same row when their length changes, so that no gap and no overlap appears. */
export function changeAndFollow(p: Project, ids: string[], fn: (l: Layer) => Layer): Project {
  for (const old of p.layers.filter((l) => ids.includes(l.id) && !l.locked).sort((a, b) => a.start - b.start)) {
    const now = p.layers.find((l) => l.id === old.id)!, next = fn(now), d = next.end - now.end
    p = { ...p, layers: (d ? shift(p.layers, now.row, now.end, d, [now.id]) : p.layers).map((l) => (l.id === now.id ? next : l)) }
  }
  return grow(p)
}
/** Deletes layers, and closes the gaps they leave in their rows. */
export function removeAndClose(p: Project, ids: string[]): Project {
  const gone = p.layers.filter((l) => ids.includes(l.id) && !l.locked).sort((a, b) => b.start - a.start)
  let layers = p.layers.filter((l) => !gone.includes(l))
  for (const g of gone) {
    // Only what no other layer of the row fills is a gap.
    const others = layers.filter((l) => l.row === g.row), from = Math.max(g.start, ...others.filter((l) => l.start < g.start + 0.01).map((l) => Math.min(l.end, g.end))), next = Math.min(...others.filter((l) => l.start >= g.start + 0.01).map((l) => l.start))
    if (Number.isFinite(next)) layers = shift(layers, g.row, g.start + 0.02, -Math.max(0, Math.min(next, g.end) - from))
  }
  return { ...p, layers }
}

/** Splits a clip at time `t` and holds that picture for `hold` seconds. */
export function freezeAt(p: Project, id: string, t: number, hold: number, newId: () => string): { project: Project; id: string } | null {
  const l = p.layers.find((x) => x.id === id), off = l ? t - l.start : 0
  if (l?.type !== 'video' || l.locked || l.soundOnly || off < 0.02 || off > l.end - l.start - 0.02) return null
  const [a, b] = halves(l, off), at = sourceAt(l, off), move = (d: number) => Object.fromEntries(Object.entries(l.tracks).map(([n, ks]) => [n, (ks ?? []).map((q) => ({ ...q, t: q.t - d }))]))
  const still: VideoLayer = { ...structuredClone(l), id: newId(), name: `${l.name} still`, start: t, end: t + hold, trim: Math.min(at, Math.max(0, l.length - 0.001)), speed: 0, muted: true, reverse: false, fadeIn: 0, fadeOut: 0, in: null, out: null, more: l.more.filter((m) => m.phase === 'loop'), tracks: move(off) }
  const first: VideoLayer = { ...l, ...a, end: t, out: null, more: l.more.filter((m) => m.phase !== 'out') }
  const last: VideoLayer = { ...structuredClone(l), ...b, id: newId(), start: t + hold, end: l.end + hold, in: null, more: l.more.filter((m) => m.phase !== 'in'), tracks: move(off), code: l.code && { ...l.code, offset: l.code.offset + off } }
  return { project: grow({ ...p, layers: shift(p.layers, l.row, l.end, hold, [l.id]).flatMap((x) => (x.id === id ? [first, still, last] : [x])) }), id: still.id }
}

/** Splits layers at time `t`. The second halves get new ids and lie in the same row. */
export function splitLayers(p: Project, ids: string[], t: number, newId: () => string): { project: Project; made: string[] } {
  const made: string[] = []
  return { made, project: { ...p, layers: p.layers.flatMap((l) => {
    if (!ids.includes(l.id) || l.locked || t <= l.start + 0.02 || t >= l.end - 0.02) return [l]
    const off = t - l.start, id = newId(), tracks = Object.fromEntries(Object.entries(l.tracks).map(([k, keys]) => [k, (keys ?? []).map((q) => ({ ...q, t: q.t - off }))]))
    // Numbers and marks go on where the first half stops.
    const later = l.type === 'text' ? { counter: l.counter && { ...l.counter, delay: l.counter.delay - off }, mark: l.mark && { ...l.mark, delay: l.mark.delay - off } } : {}
    const [a, b] = l.type === 'video' ? halves(l, off) : [{}, {}]
    made.push(id)
    return [{ ...l, ...a, end: t, out: null, more: l.more.filter((m) => m.phase !== 'out') } as Layer, { ...structuredClone(l), ...later, ...b, id, start: t, in: null, more: l.more.filter((m) => m.phase !== 'in'), tracks, code: l.code && { ...l.code, offset: l.code.offset + off } } as Layer]
  }) } }
}
/** Moves the layers of the rows together, so that nothing is empty between them. The first one goes to `from`. */
export function closeRows(p: Project, rows: string[], from = 0): Project {
  const at = new Map<string, number>()
  for (const row of rows) {
    let end = from, by = 0
    for (const [i, l] of p.layers.filter((x) => x.row === row).sort((a, b) => a.start - b.start).entries()) { by = i ? by + Math.max(0, l.start - by - end) : l.start - from; at.set(l.id, by); end = Math.max(end, l.end - by) }
  }
  return grow({ ...p, layers: p.layers.map((l) => (at.get(l.id) ? { ...l, start: l.start - at.get(l.id)!, end: l.end - at.get(l.id)! } : l)) })
}
/** The sound of videos as clips of their own, in one new row. The videos are muted. */
export function detachSounds(p: Project, ids: string[], row: string): { project: Project; made: string[] } {
  const made: VideoLayer[] = []
  const layers = p.layers.map((l) => {
    if (l.type !== 'video' || !ids.includes(l.id) || l.locked || l.soundOnly || !l.speed || !p.assets[l.asset]?.sound) return l
    const { volume, ...tracks } = l.tracks
    made.push(makeVideo(l.asset, 100, 100, l.length, { name: `${l.name} sound`, row, start: l.start, end: l.end, trim: l.trim, speed: l.speed, reverse: l.reverse, volume: l.volume, fadeIn: l.fadeIn, fadeOut: l.fadeOut, keepPitch: l.keepPitch, soundOnly: true, tracks: volume ? { volume } : {} }))
    return { ...l, muted: true, tracks }
  })
  return { project: { ...p, layers: [...layers, ...made] }, made: made.map((l) => l.id) }
}

/** The motions that work as a transition: the next clip comes in over the end of the one before. */
export const TRANSITIONS: [string, string][] = [['fade', 'Cross-fade'], ['wipe', 'Wipe'], ['left', 'Slide'], ['zoom', 'Zoom'], ['blur', 'Blur'], ['spin', 'Spin']]
/** The layer that follows in the same row. */
export const nextInRow = (p: Project, l: Layer) => p.layers.filter((x) => x.row === l.row && x.id !== l.id && x.start > l.start).sort((a, b) => a.start - b.start)[0]
/** Lets the next clip of the row begin `d` seconds before this one ends. */
export function transition(p: Project, id: string, preset: string, d: number): Project | null {
  const l = p.layers.find((x) => x.id === id), next = l && nextInRow(p, l)
  if (!l || !next || next.locked) return null
  const over = Math.min(d, (l.end - l.start) / 2, (next.end - next.start) / 2), by = l.end - over - next.start
  const into: Layer = { ...next, start: next.start + by, end: next.end + by, in: { ...makeAnim(preset), unit: 'layer', duration: over, stagger: 0 }, ...(next.type === 'video' && { fadeIn: over }) }
  const layers = shift(p.layers, l.row, next.start, by, [id, next.id]).filter((x) => x.id !== next.id)
  // In front of the clip that it covers.
  return grow({ ...p, layers: layers.flatMap((x) => (x.id === id ? [x.type === 'video' ? { ...x, fadeOut: over } : x, into] : [x])) })
}

/** Size at which a picture fills the canvas, or fits into it. */
export function sizeFor(p: Project, w: number, h: number, how: 'fill' | 'fit') {
  const k = (how === 'fill' ? Math.max : Math.min)(p.width / w, p.height / h)
  return { w: Math.round(w * k), h: Math.round(h * k) }
}
/** Puts the picture into the middle of the canvas, as large as it. */
export function fitCanvas<L extends Layer>(p: Project, l: L, how: 'fill' | 'fit'): L {
  if (!isPicture(l)) return l
  const { x: _x, y: _y, scale: _s, rotation: _r, sx: _a, sy: _b, ...tracks } = l.tracks
  return { ...l, ...sizeFor(p, l.w, l.h, how), tracks, props: { ...l.props, x: 0, y: 0, scale: 1, rotation: 0, sx: Math.sign(l.props.sx) || 1, sy: Math.sign(l.props.sy) || 1 } }
}
export const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 }
/** Cuts off the edges. What stays keeps its size, so the layer gets smaller. */
export function withCrop<L extends ImageLayer | VideoLayer>(l: L, o: Partial<Crop>): L {
  const old = l.crop ?? NO_CROP, c = { ...old, ...o }, fix = (a: number, other: number) => limit(a, 0, 0.95 - other)
  const next = { l: fix(c.l, old.l === c.l ? 0 : c.r), r: fix(c.r, old.l === c.l ? c.l : 0), t: fix(c.t, old.t === c.t ? 0 : c.b), b: fix(c.b, old.t === c.t ? c.t : 0) }
  return { ...l, crop: Object.values(next).some((v) => v > 0) ? next : null, w: (l.w * (1 - next.l - next.r)) / (1 - old.l - old.r), h: (l.h * (1 - next.t - next.b)) / (1 - old.t - old.b) }
}

export const NO_ADJUST: Adjust = { brightness: 1, contrast: 1, saturation: 1, hue: 0, sepia: 0 }
export const LOOKS: { id: string; name: string; adjust: Adjust | null }[] = [
  { id: 'none', name: 'Original', adjust: null },
  { id: 'vivid', name: 'Vivid', adjust: { ...NO_ADJUST, contrast: 1.12, saturation: 1.45 } },
  { id: 'soft', name: 'Soft', adjust: { ...NO_ADJUST, brightness: 1.08, contrast: 0.85, saturation: 0.85 } },
  { id: 'film', name: 'Film', adjust: { brightness: 1.02, contrast: 1.1, saturation: 0.8, hue: -6, sepia: 0.22 } },
  { id: 'warm', name: 'Warm', adjust: { brightness: 1.03, contrast: 1.02, saturation: 1.25, hue: -10, sepia: 0.3 } },
  { id: 'cold', name: 'Cold', adjust: { ...NO_ADJUST, contrast: 1.05, saturation: 0.75, hue: 14 } },
  { id: 'mono', name: 'Black and white', adjust: { ...NO_ADJUST, contrast: 1.15, saturation: 0 } },
  { id: 'sepia', name: 'Sepia', adjust: { ...NO_ADJUST, sepia: 0.9 } },
  { id: 'night', name: 'Night', adjust: { brightness: 0.55, contrast: 1.2, saturation: 0.55, hue: 8, sepia: 0 } },
]
/** The adjustment as a canvas filter, or an empty text when it changes nothing. */
export function filterOf(a: Adjust | null): string {
  if (!a) return ''
  const n = (v: number) => Math.round(Math.max(0, v) * 1000) / 1000
  return [a.brightness !== 1 && `brightness(${n(a.brightness)})`, a.contrast !== 1 && `contrast(${n(a.contrast)})`, a.sepia > 0 && `sepia(${Math.min(1, n(a.sepia))})`, a.hue !== 0 && `hue-rotate(${Math.round(a.hue * 10) / 10}deg)`, a.saturation !== 1 && `saturate(${n(a.saturation)})`].filter(Boolean).join(' ')
}
