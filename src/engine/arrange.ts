import { layerBox } from './render'
import { restTime } from './review'
import { propAt } from './keyframes'
import { beatsOf } from './tempo'
import type { AnimProp, Keyframe, Layer, Project } from './types'

/** Places and times of several layers at once, worked out from their measured sizes. Used for the AI connection. */
export interface Arrange {
  /** A list in the list is one piece: its layers keep their places and times to each other. */
  ids: (string | string[])[]
  layout?: 'row' | 'column' | 'grid'; gap?: number; gapY?: number; columns?: number; align?: 'start' | 'center' | 'end'
  x?: number; y?: number; dx?: number; dy?: number; scale?: number; fitWidth?: number; fitHeight?: number
  start?: number; shift?: number; stagger?: number; beats?: number; ends?: 'keep' | 'move'; copy?: boolean
}
export interface Bounds { x0: number; y0: number; x1: number; y1: number }
const r1 = (v: number) => Math.round(v * 10) / 10

/** Bounds in the scene when the layer rests, without the camera. */
export function restBounds(l: Layer): Bounds {
  const t = restTime(l) - l.start, b = layerBox(l, t), at = (k: AnimProp) => propAt(l, k, t), a = (at('rotation') * Math.PI) / 180, s = at('scale'), xs: number[] = [], ys: number[] = []
  for (const x of [b.x, b.x + b.w]) for (const y of [b.y, b.y + b.h]) { xs.push(at('x') + (x * Math.cos(a) - y * Math.sin(a)) * s); ys.push(at('y') + (x * Math.sin(a) + y * Math.cos(a)) * s) }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}
export const around = (list: Bounds[]): Bounds => ({ x0: Math.min(...list.map((b) => b.x0)), y0: Math.min(...list.map((b) => b.y0)), x1: Math.max(...list.map((b) => b.x1)), y1: Math.max(...list.map((b) => b.y1)) })

/** Changes a value and its keyframes alike, so that a motion stays as it is. */
const turn = <L extends Layer>(l: L, prop: AnimProp, fn: (v: number) => number): L => ({ ...l, props: { ...l.props, [prop]: r1(fn(l.props[prop]) * 1000) / 1000 }, tracks: l.tracks[prop]?.length ? { ...l.tracks, [prop]: l.tracks[prop]!.map((k): Keyframe => ({ ...k, v: fn(k.v) })) } : l.tracks })
const move = <L extends Layer>(l: L, dx: number, dy: number): L => { const a = dx ? turn(l, 'x', (v) => v + dx) : l; return dy ? turn(a, 'y', (v) => v + dy) : a }

export function arrangeLayers(p: Project, o: Arrange, newId: () => string): { project: Project; ids: string[]; notes: string[] } {
  const notes: string[] = [], pieces = o.ids.map((x) => (Array.isArray(x) ? x : [x])), flat = pieces.flat(), twice = flat.find((id, i) => flat.indexOf(id) !== i)
  if (twice) throw new Error(`The id "${twice}" is given twice.`)
  let list = flat.map((id) => {
    const l = p.layers.find((x) => x.id === id)
    if (!l) throw new Error(`There is no layer with the id "${id}". Call get_project for the ids.`)
    if (l.locked && !o.copy) throw new Error(`The layer "${l.name}" is locked by the user. Leave it, or ask the user to unlock it.`)
    return l
  })
  if (o.copy) {
    // Copies that shared a row, or showed through each other, do so among themselves.
    const rows = new Map<string, string>()
    for (const l of list) if (!rows.has(l.row)) rows.set(l.row, newId())
    list = list.map((l) => ({ ...structuredClone(l), id: newId(), row: rows.get(l.row)!, locked: false, mask: l.mask && { ...l.mask, row: rows.get(l.mask.row) ?? l.mask.row } }))
  }

  // Which piece each layer belongs to.
  const owner = pieces.flatMap((q, i) => q.map(() => i)), count = pieces.length, each = <T>(fn: (mine: Layer[]) => T) => pieces.map((_, i) => fn(list.filter((_, j) => owner[j] === i)))

  if (o.layout) {
    const gap = o.gap ?? Math.round(Math.min(p.width, p.height) * 0.04), gapY = o.gapY ?? gap, size = each((q) => around(q.map(restBounds))).map((b) => ({ ...b, w: b.x1 - b.x0, h: b.y1 - b.y0 }))
    const cols = o.layout === 'row' ? count : o.layout === 'column' ? 1 : Math.min(count, o.columns ?? Math.ceil(Math.sqrt(count))), lanes = Math.ceil(count / cols)
    const most = (n: number, of: (i: number) => number, pick: (i: number) => number) => Array.from({ length: n }, (_, k) => Math.max(...size.map((_, i) => (pick(i) === k ? of(i) : 0))))
    const wide = most(cols, (i) => size[i].w, (i) => i % cols), high = most(lanes, (i) => size[i].h, (i) => Math.floor(i / cols)), share = o.align === 'start' ? 0 : o.align === 'end' ? 1 : 0.5
    const from = (sizes: number[], k: number, g: number) => sizes.slice(0, k).reduce((s, v) => s + v + g, 0)
    const old = around(size), total = { w: from(wide, cols, gap) - gap, h: from(high, lanes, gapY) - gapY }
    const X = (o.x ?? (old.x0 + old.x1) / 2) - total.w / 2, Y = (o.y ?? (old.y0 + old.y1) / 2) - total.h / 2
    list = list.map((l, j) => {
      const i = owner[j], c = i % cols, r = Math.floor(i / cols), s = size[i]
      // In a row the sizes differ across it, in a column along it. In a grid each one lies in the middle of its cell, or at its side.
      const x = X + from(wide, c, gap) + (wide[c] - s.w) * (o.layout === 'row' ? 0.5 : share), y = Y + from(high, r, gapY) + (high[r] - s.h) * (o.layout === 'row' ? share : 0.5)
      return move(l, r1(x - s.x0), r1(y - s.y0))
    })
  }
  // As one group from here on.
  const box = around(list.map(restBounds)), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2
  const fits = [o.fitWidth && (p.width * o.fitWidth) / Math.max(1, box.x1 - box.x0), o.fitHeight && (p.height * o.fitHeight) / Math.max(1, box.y1 - box.y0)].filter((v): v is number => !!v), k = (o.scale ?? 1) * (fits.length ? Math.min(...fits) : 1)
  if (Math.abs(k - 1) > 1e-4) list = list.map((l) => turn(turn(turn(l, 'scale', (v) => v * k), 'x', (v) => cx + (v - cx) * k), 'y', (v) => cy + (v - cy) * k))
  const dx = (o.x === undefined ? 0 : o.x - cx) + (o.dx ?? 0), dy = (o.y === undefined ? 0 : o.y - cy) + (o.dy ?? 0)
  if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) list = list.map((l) => move(l, dx, dy))

  const first = Math.min(...list.map((l) => l.start)), from = o.start ?? first + (o.shift ?? 0)
  if (o.beats !== undefined || o.stagger !== undefined) {
    const begins = each((q) => Math.min(...q.map((l) => l.start)))
    let times: number[]
    if (o.beats !== undefined) {
      const beats = beatsOf(p).filter((t) => t >= from - 0.02)
      if (!beats.length) throw new Error('The project has no beat there. Set "beat" with set_project first.')
      times = begins.map((_, i) => beats[i * o.beats!])
      if (times.some((t) => t === undefined)) throw new Error(`There are only ${beats.length} beats from ${r1(from)} s to the end, too few for ${count} ${count === 1 ? 'piece' : 'pieces'}. Make the project longer, or use fewer beats.`)
    } else times = begins.map((_, i) => from + i * o.stagger!)
    list = list.map((l, j) => {
      const start = Math.round((times[owner[j]] + l.start - begins[owner[j]]) * 1000) / 1000, end = o.ends === 'move' ? start + l.end - l.start : l.end
      if (end - start < 0.1) throw new Error(`"${l.name}" would begin at ${start} s, but ends at ${r1(end)} s. Use "ends": "move", or a smaller stagger.`)
      return { ...l, start, end }
    })
  } else if (from !== first) list = list.map((l) => ({ ...l, start: l.start + from - first, end: l.end + from - first }))
  if (list.some((l) => l.start < 0)) throw new Error('A layer would begin before 0 s.')

  const layers = o.copy ? [...p.layers, ...p.layers.flatMap((l) => { const i = flat.indexOf(l.id); return i < 0 ? [] : [list[i]] })] : p.layers.map((l) => list[flat.indexOf(l.id)] ?? l), duration = Math.max(p.duration, ...list.map((l) => l.end))
  if (duration > p.duration) notes.push(`The project is now ${Math.round(duration * 100) / 100} s long.`)
  return { project: { ...p, layers, duration }, ids: list.map((l) => l.id), notes }
}
