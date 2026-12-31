import type { Keyframe } from './types'

// Every number and color of a layer can have keyframes. The ones outside "props" are named by their path, for example
// "shadow.blur" or "bits.3.x". A color is kept as a number (0xrrggbb), so all keyframe tools work with it as they are.

const NAMES: Record<string, string> = {
  size: 'Text size', lineHeight: 'Line height', strokeWidth: 'Outline width', stroke: 'Outline color', tint: 'Blend to', accent: 'Accent color', w: 'Width', h: 'Height', radius: 'Corner radius', points: 'Points', dash: 'Dash', gap: 'Gap',
  'fill.color': 'Fill color', 'fill.color2': 'Second color', 'fill.angle': 'Fill angle',
  'shadow.color': 'Shadow color', 'shadow.blur': 'Shadow softness', 'shadow.x': 'Shadow X', 'shadow.y': 'Shadow Y',
  'depth.size': 'Depth length', 'depth.angle': 'Depth angle', 'depth.color': 'Depth color', 'split.size': 'Split width', 'split.angle': 'Split angle', 'split.a': 'Left color', 'split.b': 'Right color',
  'copies.count': 'Copies', 'copies.x': 'Copy shift X', 'copies.y': 'Copy shift Y', 'copies.rotation': 'Copy turn', 'copies.radius': 'Copy distance', 'copies.scale': 'Copy scale', 'copies.fade': 'Copy fade', 'copies.delay': 'Copy delay', 'copies.color': 'Last color',
  'mark.color': 'Marker color', 'mark.size': 'Marker size', 'mark.pad': 'Marker padding', 'mark.radius': 'Marker corners', 'path.radius': 'Circle radius', 'path.lift': 'Lift from the curve', 'path.height': 'Wave height', 'path.length': 'Wave length',
  'background.color': 'Background', 'background.color2': 'Background 2', 'background.angle': 'Background angle', 'background.pattern.color': 'Pattern color', 'background.pattern.opacity': 'Pattern opacity', 'background.pattern.size': 'Pattern size', 'background.pattern.angle': 'Pattern angle',
  volume: 'Volume', 'adjust.brightness': 'Brightness', 'adjust.contrast': 'Contrast', 'adjust.saturation': 'Saturation', 'adjust.hue': 'Hue', 'adjust.sepia': 'Sepia',
  'look.grain': 'Film grain', 'look.vignette': 'Dark corners', 'look.scanlines': 'Scan lines',
}
const BIT: Record<string, string> = { x: 'X', y: 'Y', rotation: 'rotation', scale: 'scale', opacity: 'opacity', color: 'color' }

/** Readable name of a path, or undefined when it cannot have keyframes. */
export function pathName(path: string): string | undefined {
  if (Object.hasOwn(NAMES, path)) return NAMES[path]
  const bit = /^bits\.(\d+)\.(\w+)$/.exec(path)
  if (bit && Object.hasOwn(BIT, bit[2])) return `Letter ${Number(bit[1]) + 1} ${BIT[bit[2]]}`
  const mid = /^(fill|background)\.mid\.(\d+)\.(at|color)$/.exec(path)
  return mid ? `Color ${Number(mid[2]) + 2}${mid[3] === 'at' ? ' place' : ''}` : undefined
}
export const isColorPath = (path: string) => /(^|\.)(color2?|stroke|tint|accent)$|^split\.[ab]$/.test(path)

const HEX = /^#[0-9a-f]{6}$/i
export const toHex = (v: number) => `#${Math.min(0xffffff, Math.max(0, Math.round(v))).toString(16).padStart(6, '0')}`
export const fromHex = (c: string) => (HEX.test(c) ? parseInt(c.slice(1), 16) : 0)

/** The value at a path, or undefined when the layer has none there: a shadow that is switched off has no blur. */
export function readPath(o: object, path: string): number | undefined {
  let v: unknown = o
  for (const k of path.split('.')) { if (!v || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined; v = (v as Record<string, unknown>)[k] }
  return typeof v === 'number' ? v : typeof v === 'string' && HEX.test(v) ? fromHex(v) : undefined
}
/** A copy with another value at the path. The rest is shared. */
export function writePath<O extends object>(o: O, path: string, v: number): O {
  if (readPath(o, path) === undefined) return o
  const set = (x: unknown, keys: string[]): unknown => {
    if (!keys.length) return typeof x === 'string' ? toHex(v) : v
    const [k, ...rest] = keys, copy = (Array.isArray(x) ? [...x] : { ...(x as object) }) as Record<string, unknown>
    copy[k] = set(copy[k], rest)
    return copy
  }
  return set(o, path.split('.')) as O
}

export function mixNumber(a: number, b: number, k: number, color: boolean): number {
  if (!color) return a + (b - a) * k
  const part = (s: number) => { const p = (a >> s) & 255, q = (b >> s) & 255; return Math.min(255, Math.max(0, Math.round(p + (q - p) * k))) << s }
  return part(16) | part(8) | part(0)
}

/** Paths with keyframes that this layer still has a value for. */
export const livePaths = (o: { tracks: Partial<Record<string, Keyframe[]>> }) => Object.keys(o.tracks).filter((n) => o.tracks[n]?.length && pathName(n) && readPath(o, n) !== undefined)
