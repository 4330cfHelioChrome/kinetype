import { splitText } from './layers'
import { placeLines, sounds, type Phrase } from './listen'
import { layerBox, type Box } from './render'
import type { Keyframe, Layer, Project, TextLayer } from './types'

export interface RetimeOptions {
  /** The layers in the order of the song. Without them, every text that is heard. */
  ids?: string[]
  phrases: Phrase[]
  /** Seconds between the clock of the music and the clock of the project. */
  move: number
  split?: 'line' | 'word'
  /** Where split texts go: 'block' is their place in the text, 'layer' the place of the whole text. */
  place?: 'block' | 'layer'
  lead: number
  hold: number
}
export interface Retimed { id: string; text: string; start: number; end: number; sure: number }

const isText = (l: Layer): l is TextLayer => l.type === 'text'
const rowsIn = (l: TextLayer) => l.text.split('\n').filter((s) => s.trim())
const onCanvas = (l: Layer): Box => { const b = layerBox(l), s = Math.abs(l.props.scale); return { x: l.props.x + b.x * s, y: l.props.y + b.y * s, w: b.w * s, h: b.h * s } }
/** Two texts that can be read at the same time. */
function apart(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w <= 0 || h <= 0 || w * h < 0.2 * Math.min(a.w * a.h, b.w * b.h)
}
/** Gives a layer another time. Keyframes that span the layer are stretched with it, short ones stay as they are. */
export function withTime<L extends Layer>(l: L, start: number, end: number): L {
  const old = l.end - l.start, now = end - start, last = Math.max(0, ...Object.values(l.tracks).flatMap((k) => (k ?? []).map((x) => x.t)))
  if (!last || (last < old * 0.9 && last <= now)) return { ...l, start, end }
  const k = now / Math.max(old, last)
  return { ...l, start, end, tracks: Object.fromEntries(Object.entries(l.tracks).map(([n, keys]) => [n, keys?.map((x: Keyframe) => ({ ...x, t: x.t * k }))])) }
}

interface Found { sure: number; start: number; end: number; lines: ReturnType<typeof placeLines> }
/** When each layer is sung. The lines of a text are looked for one by one, since there may be long pauses between them. */
function find(layers: TextLayer[], phrases: Phrase[]): Found[] {
  const placed = placeLines(layers.flatMap(rowsIn), phrases)
  let at = 0
  return layers.map((l) => {
    const texts = rowsIn(l), lines = placed.slice(at, (at += texts.length)), n = texts.map((s) => sounds(s).length)
    return { lines, start: lines[0].start, end: lines.at(-1)!.end, sure: lines.reduce((s, x, i) => s + x.sure * n[i], 0) / Math.max(1, n.reduce((a, b) => a + b, 0)) }
  })
}

/** Moves texts that are already there to the time when they are sung. Look, place and motion stay. */
export function retime(p: Project, o: RetimeOptions, boxOf: (l: Layer) => Box = onCanvas): { project: Project; done: Retimed[]; left: TextLayer[] } {
  let order: TextLayer[], found: Found[]
  const left: TextLayer[] = []
  if (o.ids) {
    order = [...new Set(o.ids)].map((id) => {
      const l = p.layers.find((x) => x.id === id)
      if (!l) throw new Error(`There is no layer "${id}". See get_project.`)
      if (!isText(l) || !sounds(l.text).length) throw new Error(`The layer "${l.name}" has no words.`)
      if (l.locked) throw new Error(`The layer "${l.name}" is locked by the user. Leave it, or ask the user to unlock it.`)
      return l
    })
    found = find(order, o.phrases)
    if (!found.some((f) => f.sure >= 0.4)) throw new Error('None of these texts was heard in the music. Compare them with the result of listen_to_music.')
  } else {
    const all = p.layers.filter((l): l is TextLayer => isText(l) && !l.locked && l.visible && !l.counter && sounds(l.text).length > 0)
    if (!all.length) throw new Error('The project has no text that can be moved. Use set_lyrics to add the lyrics.')
    // Nobody tells the order: by time, and for texts of the same time from either end of the list, or down the picture. The best match wins.
    const back = [...all].reverse(), tries = [[...all].sort((a, b) => a.start - b.start), back.sort((a, b) => a.start - b.start), [...all].sort((a, b) => a.start - b.start || a.props.y - b.props.y || a.props.x - b.props.x)]
    const seen = new Set<string>(), results = tries.filter((t) => { const k = t.map((l) => l.id).join(); return !seen.has(k) && !!seen.add(k) }).map((t) => ({ t, f: find(t, o.phrases) }))
    const score = (r: { t: TextLayer[]; f: Found[] }) => r.f.reduce((s, x, i) => s + x.sure * sounds(r.t[i].text).length, 0)
    const best = results.reduce((a, b) => (score(b) > score(a) ? b : a))
    order = best.t.filter((_, i) => best.f[i].sure >= 0.4)
    left.push(...best.t.filter((l) => !order.includes(l)))
    if (!order.length) throw new Error('None of the texts of the project was heard in the music. Compare them with the result of listen_to_music, correct them, or give the layers in the order of the song.')
    found = left.length ? find(order, o.phrases) : best.f
  }

  const from = new Map<string, TextLayer[]>(), units: { l: TextLayer; start: number; end: number; sure: number }[] = []
  for (const [i, l] of order.entries()) {
    const f = found[i]
    if (!o.split) { units.push({ l, start: f.start, end: f.end, sure: f.sure }); continue }
    const times = o.split === 'line' ? f.lines : f.lines.flatMap((x) => x.words.map((w) => ({ ...w, sure: x.sure })))
    const parts = splitText(l, o.split).map((x) => (o.place === 'block' ? { ...x, row: l.row } : { ...l, id: x.id, name: x.name, text: x.text, bits: x.bits }))
    from.set(l.id, parts)
    parts.forEach((x, k) => {
      // Usually both are the same words. If not, they share the time evenly.
      const t = times.length === parts.length ? times[k] : { start: f.start + ((f.end - f.start) * k) / parts.length, end: f.start + ((f.end - f.start) * (k + 1)) / parts.length, sure: f.sure }
      units.push({ l: x, start: t.start, end: t.end, sure: t.sure })
    })
  }
  if (units.length > 1500) throw new Error('These are more than 1500 layers. Use split "line".')

  const time = new Map<string, Retimed>()
  let next: { start: number; end: number; l: TextLayer; box: Box } | null = null
  for (const u of [...units].reverse()) {
    const start = Math.max(0, u.start + o.move - o.lead), sung = u.end + o.move, box = boxOf(u.l)
    let end = Math.max(start + 0.05, Math.min(sung + o.hold, next?.start ?? Infinity))
    // Texts that were seen next to each other stay together until the last of them was sung.
    if (next && u.l.end > next.l.start + 0.05 && next.l.end > u.l.start + 0.05 && apart(box, next.box)) end = Math.max(end, next.end)
    // Sung before the project begins: it cannot be shown, so it stays as it is.
    if (sung > 0) time.set(u.l.id, { id: u.l.id, text: u.l.text, start, end, sure: u.sure })
    next = { start, end, l: u.l, box }
  }
  const moved = (l: Layer) => { const t = time.get(l.id); return t ? withTime(l, t.start, t.end) : l }
  return { project: { ...p, layers: p.layers.flatMap((l) => { const parts = from.get(l.id); return parts ? parts.map(moved).reverse() : [moved(l)] }) }, done: units.flatMap((u) => time.get(u.l.id) ?? []), left }
}
