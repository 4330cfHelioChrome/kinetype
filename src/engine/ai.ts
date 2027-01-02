import { changeAndFollow, detachSounds, fitCanvas, freezeAt, hasInk, isPicture, nextInRow, removeAndClose, splitLayers, transition, TRANSITIONS, LOOKS, MAX_SPEED, MIN_SPEED, NO_ADJUST, NO_CROP, withSpeed } from './clip'
import { makeBit } from './bits'
import { buildFlight, cameraMove, type CameraMove, type Flight } from './camera'
import { makePath } from './curve'
import { canHave, EFFECTS, makeCopies, makeDepth, makeMark, makeSplit, markColor, unitOf } from './effects'
import type { Animated } from './keyframes'
import { PATTERN } from './look'
import { fromHex, isColorPath, pathName, readPath, toHex } from './paths'
import { node, refit, scaleNodes } from './pen'
import { inOutPreset, loopPreset, makeAnim, makeLoop } from './presets'
import { emptyProject, makeCamera, makeImage, makeShape, makeText, makeVideo } from './project'
import { easing } from './easing'
import { followShape, type Follow } from './scenes'
import { codeOf, compile, ScriptError } from './script'
import { PART } from './tempo'
import { COUNTER } from './text'
import { ANIM_PROPS, CAM_PROPS, type AnimProp, type AnimSpec, type CamProp, type Extra, type Keyframe, type Layer, type LoopSpec, type Paint, type Project, type ShapeKind, type TextLayer, type TextPath, type Unit } from './types'

/*
 * Turns what an AI asks for into a changed project. The kinds and limits of the values were checked before (electron/mcp/tools.cjs).
 * Everything here either succeeds as a whole or throws an Error whose text helps the AI to correct itself.
 */

type Any = Record<string, unknown>
export type LayerChange = Any & { id?: string; type?: Layer['type'] }
type KeySpec = Record<string, { t: number; v: number | string; ease?: string }[]>
export interface Outcome { project: Project; ids: string[]; notes: string[]; /** Text layers whose circle should close. */ fit: string[]; /** Text layers that should take a share of the width of the canvas. */ widths: Record<string, number> }

const TEXT = ['text', 'font', 'size', 'weight', 'italic', 'align', 'lineHeight', 'letters', 'accent', 'path', 'mark', 'counter', 'bits', 'bend', 'along', 'tracking', 'fitWidth']
const VIDEO = ['trim', 'speed', 'reverse', 'volume', 'muted', 'fadeIn', 'fadeOut', 'keepPitch', 'soundOnly'], PICTURE = ['crop', 'adjust', 'asset']
const SHAPE = ['shape', 'points', 'nodes', 'closed', 'dash', 'gap', 'march', 'round', 'trimStart', 'trimEnd', 'trimShift']
const DIRECT = ['trim', 'reverse', 'volume', 'muted', 'fadeIn', 'fadeOut', 'keepPitch', 'soundOnly', 'name', 'visible', 'pinned', 'blend', 'choppy', 'tint', 'text', 'font', 'size', 'weight', 'italic', 'align', 'lineHeight', 'letters', 'accent', 'shape', 'w', 'h', 'radius', 'points', 'closed', 'stroke', 'strokeWidth', 'dash', 'gap', 'march', 'round']
const round = (v: number) => Math.round(v * 1000) / 1000
const isObj = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A group that can be off: null switches it off, values change it, and `base` fills the rest when it was off. */
const part = <T extends object>(v: unknown, old: T | null, base: () => T): T | null => (v === null ? null : { ...(old ?? base()), ...(v as Partial<T>) })

function paint(v: unknown, old: Paint | null): Paint | null {
  if (v === null) return null
  const base: Paint = old ?? { color: '#ffffff', color2: null, angle: 90 }
  if (typeof v === 'string') return { ...base, color: v, color2: null, mid: undefined, kind: undefined }
  const { kind, ...rest } = v as Any
  return { ...base, ...rest, ...(kind !== undefined && { kind: kind === 'linear' ? undefined : kind }) } as Paint
}
function motion(v: unknown, old: AnimSpec | null): AnimSpec | null {
  if (v === null) return null
  if (typeof v === 'string') return makeAnim(v)
  const { from, ...rest } = v as Any, preset = rest.preset as string, base = old?.preset === preset ? old : makeAnim(preset)
  return { ...base, ...rest, from: base.from && { ...base.from, ...(from as object) } } as AnimSpec
}
function looped(v: unknown, old: LoopSpec | null): LoopSpec | null {
  if (v === null) return null
  if (typeof v === 'string') return makeLoop(v)
  const o = v as Partial<LoopSpec>
  return { ...(old?.preset === o.preset ? old! : makeLoop(o.preset!)), ...o }
}
function extra(m: { phase: Extra['phase']; motion: unknown }): Extra {
  const id = typeof m.motion === 'string' ? m.motion : (m.motion as { preset: string }).preset, loop = m.phase === 'loop'
  if (loop ? !loopPreset(id) : !inOutPreset(id) && id !== 'custom') throw new Error(`"${id}" is not a preset for "${m.phase}". See get_reference "motions".`)
  return loop ? { phase: 'loop', spec: looped(m.motion, null)! } : { phase: m.phase as 'in' | 'out', spec: motion(m.motion, null)! }
}

/** Puts the given keyframes on something that has them. */
function withTracks<O extends object>(o: O & { tracks: Partial<Record<string, Keyframe[]>> }, spec: KeySpec, props: readonly string[], length: number, who: string, notes: string[]): O {
  const tracks = { ...o.tracks }
  for (const [prop, list] of Object.entries(spec)) {
    if (!props.includes(prop) && !pathName(prop)) throw new Error(`${who}: "${prop}" cannot have keyframes. See get_reference "keyframes".`)
    if (!list.length) { delete tracks[prop]; continue }
    if (!props.includes(prop) && readPath(o, prop) === undefined) throw new Error(`${who}: "${prop}" is switched off, so it cannot have keyframes. Set it first, in the same call.`)
    const color = isColorPath(prop)
    const keys = list.map((k): Keyframe => {
      if ((typeof k.v === 'string') !== color) throw new Error(`${who}: keyframes of "${prop}" need ${color ? 'colors such as "#ff8800"' : 'numbers'}.`)
      return { t: k.t, v: typeof k.v === 'string' ? fromHex(k.v) : k.v, ease: k.ease ?? 'easeInOut' }
    }).sort((a, b) => a.t - b.t)
    keys.forEach((k, i) => { if (i && k.t - keys[i - 1].t < 0.004) throw new Error(`${who}: "${prop}" has two keyframes at ${k.t} s.`) })
    if (keys[keys.length - 1].t > length + 0.001) notes.push(`${who}: keyframes of "${prop}" lie after its end (${round(length)} s).`)
    tracks[prop] = keys
  }
  return { ...o, tracks }
}

const byRef = (p: Project, ref: string) => p.layers.find((l) => l.id === ref) ?? p.layers.find((l) => l.name === ref) ?? p.layers.find((l) => l.row === ref)

/** `dims` gives the size of an embedded picture. */
export function changeLayers(p: Project, changes: LayerChange[], dims: (asset: string) => { w: number; h: number } | null = () => null, defaults: Any = {}): Outcome {
  // One entry for several layers.
  changes = changes.flatMap(({ ids: many, ...c }) => { if (!many) return [c]; if (c.id) throw new Error('Give "id" or "ids", not both.'); return (many as string[]).map((id) => ({ ...c, id })) })
  const notes: string[] = [], ids: string[] = [], fit: string[] = [], masks: [string, unknown][] = [], follows: [string, Follow & { path: string }][] = [], widths: Record<string, number> = {}
  let layers = [...p.layers]
  for (const [n, given] of changes.entries()) {
    let c = { ...(!given.type && (given.id !== undefined || 'text' in given || 'shape' in given || 'asset' in given) ? { ...defaults, type: undefined } : defaults), ...given } as LayerChange
    const old = c.id === undefined ? undefined : layers.find((l) => l.id === c.id), short = Math.min(p.width, p.height)
    if (c.id !== undefined && !old) throw new Error(`There is no layer with the id "${c.id}". Call get_project for the ids.`)
    if (old?.locked) throw new Error(`The layer "${old.name}" is locked by the user. Leave it, or ask the user to unlock it.`)
    const type = old?.type ?? c.type ?? (typeof c.text === 'string' ? 'text' : c.shape ? 'shape' : c.asset ? (p.assets[String(c.asset)]?.kind === 'video' ? 'video' : 'image') : undefined), who = old ? `Layer "${old.name}"` : `New layer ${n + 1}`
    if (!type) throw new Error(`${who}: give a type (text, shape, image or video).`)
    if (old && c.type && c.type !== old.type) throw new Error(`${who} is of type ${old.type}. Delete it and add another one instead.`)
    const misfit = (k: string) => (type !== 'text' && TEXT.includes(k)) || (type !== 'shape' && SHAPE.includes(k)) || (type === 'text' && ['w', 'h', 'radius'].includes(k)) || ((type === 'image' || type === 'video') && ['fill', 'stroke', 'strokeWidth'].includes(k)) || (type !== 'image' && type !== 'video' && PICTURE.includes(k)) || (type !== 'video' && VIDEO.includes(k))
    c = Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== undefined && (k in given || !misfit(k))))
    const wrong = Object.keys(c).filter(misfit)
    if (wrong.length) throw new Error(`${who} is of type ${type}, which has no ${wrong.map((k) => `"${k}"`).join(', ')}.${type === 'text' && (wrong.includes('w') || wrong.includes('h')) ? ' The size of a text follows from "size".' : ''}`)

    let l: Layer
    if (old) l = old
    else if (type === 'text') {
      if (typeof c.text !== 'string') throw new Error(`${who}: "text" is missing.`)
      l = makeText(c.text, { name: c.text.split('\n')[0].slice(0, 40) || 'Text', size: Math.round(short * 0.16) })
    } else if (type === 'shape') l = makeShape((c.shape as ShapeKind) ?? (c.nodes ? 'path' : 'rect'), c.closed === false ? { fill: null, strokeWidth: Math.max(2, Math.round(short * 0.012)) } : {})
    else if (type === 'video') {
      const asset = p.assets[String(c.asset)]
      if (asset?.kind !== 'video') throw new Error(`${who}: "asset" must be the id of a video or of a sound that was added as a clip. Add one with add_files.`)
      const w = asset.w || 100, h = asset.h || 100, k = Math.min(p.width / w, p.height / h)
      l = makeVideo(String(c.asset), asset.w ? Math.round(w * k) : 100, asset.h ? Math.round(h * k) : 100, asset.length ?? 0, { name: asset.name.replace(/\.[^.]+$/, ''), soundOnly: !asset.w })
      if (typeof c.w === 'number' && c.h === undefined) l = { ...l, h: Math.round((c.w * h) / w) }
      if (typeof c.h === 'number' && c.w === undefined) l = { ...l, w: Math.round((c.h * w) / h) }
    } else {
      const asset = p.assets[String(c.asset)], d = dims(String(c.asset))
      if (asset?.kind !== 'image') throw new Error(`${who}: "asset" must be the id of a picture. Add one with add_files.`)
      const w = d?.w ?? 400, h = d?.h ?? 400, k = Math.min(1, (p.width * 0.7) / w, (p.height * 0.7) / h)
      l = makeImage(String(c.asset), Math.round(w * k), Math.round(h * k), { name: asset.name })
      // One side is enough to size a picture.
      if (typeof c.w === 'number' && c.h === undefined) l = { ...l, h: Math.round((c.w * h) / w) }
      if (typeof c.h === 'number' && c.w === undefined) l = { ...l, w: Math.round((c.h * w) / h) }
    }
    if (old && c.asset !== undefined) { const a = p.assets[String(c.asset)]; if (a?.kind !== type) throw new Error(`${who}: "asset" must be the id of a ${type === 'video' ? 'video' : 'picture'}.`); l = { ...l, asset: String(c.asset), ...(l.type === 'video' && { length: a.length ?? 0 }) } as Layer }
    if (l.type === 'video' && c.speed !== undefined) { const speed = Number(c.speed); l = speed === 0 ? { ...l, speed: 0 } : old && l.speed && c.end === undefined ? withSpeed(l, speed) : { ...l, speed: Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed)) } }

    const start = (c.start as number) ?? (old ? l.start : 0), trim = l.type === 'video' ? (c.trim as number) ?? l.trim : 0, last0 = l.type === 'video' && l.speed ? start + Math.max(0, l.length - trim) / l.speed : Infinity
    if (l.type === 'video' && trim >= l.length) throw new Error(`${who}: the file is only ${round(l.length)} s long, so it cannot begin at ${trim}.`)
    let end = (c.end as number) ?? (type === 'video' && Number.isFinite(last0) && !old ? last0 : old ? l.end : start < p.duration - 0.05 ? p.duration : start + 4)
    if (end > last0 + 0.01) { if (c.end !== undefined) notes.push(`${who}: the file ends at ${round(last0)} s of the project, so the clip ends there too.`); end = last0 }
    if (end - start < 0.02) throw new Error(`${who}: the end (${end}) must be after the start (${start}).`)
    l = { ...l, start, end, ...Object.fromEntries(DIRECT.filter((k) => c[k] !== undefined).map((k) => [k, c[k]])) } as Layer
    if (typeof c.row === 'string') l = { ...l, row: layers.find((x) => x.id === c.row || x.name === c.row)?.row ?? c.row }
    if (l.type === 'shape' && Array.isArray(c.nodes)) {
      if (l.shape !== 'path') throw new Error(`${who}: "nodes" need the shape "path".`)
      if (c.nodes.length < 2) throw new Error(`${who}: a path needs two points or more.`)
      const drawn = refit({ ...l, w: 1, h: 1, nodes: c.nodes.map((q) => node(0, 0, q as object)) })
      l = c.w || c.h ? { ...drawn, w: (c.w as number) ?? drawn.w, h: (c.h as number) ?? drawn.h } : drawn
    } else if (l.type === 'shape' && l.shape === 'path' && !l.nodes.length) throw new Error(`${who}: the shape "path" needs "nodes".`)

    const props = Object.fromEntries(ANIM_PROPS.filter((k) => c[k] !== undefined).map((k) => [k, c[k] as number])) as Partial<Record<AnimProp, number>>
    l = { ...l, props: { ...l.props, ...props } }
    if (hasInk(l) && c.fill !== undefined) l = { ...l, fill: paint(c.fill, l.fill) }
    if (c.in !== undefined) l = { ...l, in: motion(c.in, l.in) }
    if (c.out !== undefined) l = { ...l, out: motion(c.out, l.out) }
    if (c.loop !== undefined) l = { ...l, loop: looped(c.loop, l.loop) }
    if (Array.isArray(c.more)) l = { ...l, more: c.more.map(extra) }

    for (const [key, on] of [['effectsOff', false], ['effects', true]] as const) for (const id of (c[key] as string[] | undefined) ?? []) {
      const e = EFFECTS.find((x) => x.id === id)!
      if (on && !canHave(e, l)) throw new Error(`${who}: the effect "${id}" does not work on ${isPicture(l) ? `a ${type === 'image' ? 'picture' : type}` : `a ${type}`}.`)
      if (e.on(l) !== on) l = { ...l, ...(on ? e.set(l, unitOf(l)) : e.off) } as Layer
    }
    const u = unitOf(l)
    if (isPicture(l) && c.crop !== undefined) l = { ...l, crop: part(c.crop, l.crop, () => NO_CROP) }
    if (isPicture(l) && c.adjust !== undefined) l = { ...l, adjust: typeof c.adjust === 'string' ? LOOKS.find((x) => x.id === c.adjust)!.adjust : part(c.adjust, l.adjust, () => NO_ADJUST) }
    if (c.shadow !== undefined) l = { ...l, shadow: part(c.shadow, l.shadow, () => ({ color: '#000000', blur: Math.round(u * 0.15), x: 0, y: 0 })) }
    if (c.depth !== undefined) l = { ...l, depth: part(c.depth, l.depth, () => makeDepth(u)) }
    if (c.split !== undefined) l = { ...l, split: part(c.split, l.split, () => makeSplit(u)) }
    if (c.copies !== undefined) l = { ...l, copies: part(c.copies, l.copies, () => makeCopies(u)) }
    if (c.code !== undefined) {
      if (c.code === null) l = { ...l, code: null }
      else {
        const q = c.code as { name?: string; source: string; unit?: Unit; values?: Record<string, number> }, s = compile(q.source)
        if (s instanceof ScriptError) throw new Error(`${who}: line ${s.line} of the code: ${s.message}`)
        const strange = Object.keys(q.values ?? {}).filter((k) => !s.params.some((x) => x.name === k))
        if (strange.length) throw new Error(`${who}: the code has no "param" named ${strange.join(', ')}.`)
        l = { ...l, code: codeOf({ name: q.name ?? 'Code', source: q.source, unit: l.type === 'text' ? q.unit ?? 'char' : 'layer', values: q.values }) }
      }
    }
    if (l.type === 'text') {
      if (c.mark !== undefined) { const kind = isObj(c.mark) ? (c.mark.kind as 'box') : 'box'; l = { ...l, mark: part(c.mark, l.mark?.kind === kind ? l.mark : null, () => makeMark(kind, u, { color: markColor(kind, l) })) } }
      if (c.counter !== undefined) { l = { ...l, counter: part(c.counter, l.counter, () => COUNTER) }; if (l.counter && !l.text.includes('{n}')) notes.push(`${who}: the text has no {n}, so the counting number is not shown.`) }
      if (c.path !== undefined) {
        const q = c.path as (Partial<TextPath> & { fit?: boolean }) | null, { fit: close, ...rest } = q ?? {}
        l = { ...l, path: q && ({ ...(l.path?.kind === q.kind ? l.path : makePath(q.kind!, l.size)), ...rest } as TextPath) }
        if (close) { if (q?.kind !== 'circle') throw new Error(`${who}: "fit" is only for the circle.`); fit.push(l.id) }
      }
      if (isObj(c.bits)) {
        const bits: TextLayer['bits'] = { ...l.bits }
        for (const [i, b] of Object.entries(c.bits)) {
          if (!/^\d{1,5}$/.test(i)) throw new Error(`${who}: "bits" are named by the number of the letter, from 0.`)
          if (b === null) delete bits[Number(i)]
          else bits[Number(i)] = { ...makeBit(), ...bits[Number(i)], ...(b as object) }
        }
        l = { ...l, bits } as TextLayer
      }
    }
    if (isObj(c.keyframes)) l = withTracks(l, c.keyframes as KeySpec, ANIM_PROPS, end - start, who, notes) as Layer
    const idle = Object.keys(c).filter((k) => (k in props || k === 'size') && l.tracks[k]?.length && !(isObj(c.keyframes) && k in c.keyframes))
    if (idle.length) notes.push(`${who}: ${idle.join(', ')} already has keyframes, which decide. Change these, or remove them with an empty list.`)
    if (c.mask !== undefined) masks.push([l.id, c.mask])
    if (isObj(c.follow)) follows.push([l.id, c.follow as unknown as Follow & { path: string }])
    if (typeof c.fitWidth === 'number') widths[l.id] = c.fitWidth
    layers = old ? layers.map((x) => (x === old ? l : x)) : [...layers, l]
    if (c.to) { const mine = layers.filter((x) => x.row === l.row), rest = layers.filter((x) => x.row !== l.row); layers = c.to === 'front' ? [...rest, ...mine] : [...mine, ...rest] }
    ids.push(l.id)
  }
  let project: Project = { ...p, layers }
  // Last, so that a window made in the same call is known.
  for (const [id, m] of masks) {
    const me = layers.find((l) => l.id === id)!, q = m as { layer: string; invert?: boolean } | null, window = q && byRef(project, q.layer)
    if (q && !window) throw new Error(`Mask of "${me.name}": there is no layer "${q.layer}". Use an id or the exact name.`)
    if (window && window.row === me.row) throw new Error(`"${me.name}" cannot be its own mask.`)
    project = { ...project, layers: project.layers.map((l) => (l.id === id ? { ...l, mask: window ? { row: window.row, invert: q!.invert ?? false } : null } : l)) }
  }
  for (const [id, f] of follows) {
    const me = project.layers.find((l) => l.id === id)!, way = byRef(project, f.path)
    if (way?.type !== 'shape') throw new Error(`"${me.name}": there is no shape "${f.path}" to follow. Use the id or the exact name of a shape layer.`)
    if (way.id === id) throw new Error(`"${me.name}" cannot follow itself.`)
    const next = followShape(me, way, f, easing(f.ease ?? 'easeInOut'))
    if ((f.start ?? 0) + (f.duration ?? 0) > me.end - me.start + 0.001) notes.push(`"${me.name}" ends before it has gone the whole way.`)
    project = { ...project, layers: project.layers.map((l) => (l.id === id ? next : l)) }
  }
  const last = Math.max(p.duration, ...project.layers.filter((l) => ids.includes(l.id)).map((l) => l.end))
  if (last > p.duration) { project = { ...project, duration: last }; notes.push(`The project is now ${round(last)} s long.`) }
  return { project, ids, notes, fit, widths }
}

export interface ClipStep { do: string; id?: string; ids?: string[]; time?: number; times?: number[]; from?: number; to?: number; speed?: number; seconds?: number; preset?: string }
/** Editing steps, one after the other. Each one moves what follows in the same row, as in the program. */
export function editClips(p: Project, steps: ClipStep[], newId: () => string): { project: Project; lines: string[]; rows: string[] } {
  const lines: string[] = [], rows = new Set<string>()
  for (const [n, s] of steps.entries()) {
    const who = `Step ${n + 1} (${s.do})`, given = s.ids ?? (s.id ? [s.id] : [])
    if (!given.length) throw new Error(`${who}: "id" is missing.`)
    const list = given.map((id) => { const l = p.layers.find((x) => x.id === id); if (!l) throw new Error(`${who}: there is no layer with the id "${id}".`); if (l.locked) throw new Error(`${who}: "${l.name}" is locked by the user.`); return l }), l = list[0]
    const need = (k: 'time' | 'from' | 'to' | 'speed') => { const v = s[k]; if (v === undefined) throw new Error(`${who}: "${k}" is missing.`); return v }
    const inside = (t: number) => { if (t <= l.start + 0.02 || t >= l.end - 0.02) throw new Error(`${who}: "${l.name}" lasts from ${round(l.start)} to ${round(l.end)} s of the project, so it cannot be cut at ${t} s.`); return t }
    list.forEach((x) => rows.add(x.row))
    if (s.do === 'split') {
      const made = [l.id]
      for (const t of [...(s.times ?? [need('time')])].sort((a, b) => a - b)) { inside(t); const r = splitLayers(p, [made[made.length - 1]], t, newId); if (!r.made.length) throw new Error(`${who}: ${t} s is too close to another cut.`); p = r.project; made.push(...r.made) }
      lines.push(`Split "${l.name}" into ${made.join(', ')}.`)
    } else if (s.do === 'cut') {
      const a = Math.max(l.start, need('from')), b = Math.min(l.end, need('to'))
      if (b - a < 0.02 || (a <= l.start + 0.02 && b >= l.end - 0.02)) throw new Error(`${who}: "from" and "to" must lie inside of "${l.name}" (${round(l.start)}-${round(l.end)} s) and leave something of it.`)
      let gone = l.id
      if (a > l.start + 0.02) { const r = splitLayers(p, [l.id], a, newId); p = r.project; gone = r.made[0] }
      if (b < l.end - 0.02) p = splitLayers(p, [gone], b, newId).project
      p = removeAndClose(p, [gone])
      lines.push(`Took ${round(b - a)} s out of "${l.name}".`)
    } else if (s.do === 'remove') { p = removeAndClose(p, given); lines.push(`Removed ${list.map((x) => `"${x.name}"`).join(', ')}.`) }
    else if (s.do === 'speed') {
      const v = need('speed')
      if (list.some((x) => x.type !== 'video' || !x.speed)) throw new Error(`${who}: only videos and sound clips that play have a speed.`)
      p = changeAndFollow(p, given, (x) => (x.type === 'video' ? withSpeed(x, v) : x))
      lines.push(`Speed ${v}.`)
    } else if (s.do === 'freeze') {
      const r = freezeAt(p, l.id, inside(need('time')), s.seconds ?? 1, newId)
      if (!r) throw new Error(`${who}: only a playing video can be frozen.`)
      p = r.project; lines.push(`Held picture: ${r.id}.`)
    } else if (s.do === 'transition') {
      const preset = s.preset ?? 'fade'
      for (const x of [...list].sort((a, b) => a.start - b.start)) {
        const next = nextInRow(p, p.layers.find((q) => q.id === x.id)!), q = transition(p, x.id, preset, s.seconds ?? 0.6)
        if (!q || !next) throw new Error(`${who}: no unlocked layer follows "${x.name}" in the same row. Use "join" first.`)
        p = q; const into = p.layers.find((y) => y.id === next.id)!
        lines.push(`"${x.name}" goes over into "${next.name}" from ${round(into.start)} to ${round(into.start + into.in!.duration)} s.`)
      }
    } else if (s.do === 'join') {
      if (list.length < 2) throw new Error(`${who}: give two or more "ids" in the order in which they should play.`)
      let t = s.time ?? Math.min(...list.map((x) => x.start))
      const row = newId(), placed = list.map((x) => { const y = { ...x, row, start: t, end: t + x.end - x.start }; t = y.end; return y }), first = Math.min(...given.map((id) => p.layers.findIndex((x) => x.id === id)))
      const before = p.layers.slice(0, first), after = p.layers.slice(first).filter((x) => !given.includes(x.id))
      p = { ...p, layers: [...before, ...placed, ...after], duration: Math.max(p.duration, t) }
      rows.add(row)
      lines.push(`${list.length} clips play one after the other, until ${round(t)} s.`)
    } else if (s.do === 'detach_sound') {
      const r = detachSounds(p, given, newId())
      if (!r.made.length) throw new Error(`${who}: this video has no sound of its own.`)
      p = r.project; lines.push(`Sound clips: ${r.made.join(', ')}. The videos are muted.`)
    } else {
      if (list.some((x) => !isPicture(x))) throw new Error(`${who}: only for videos and images.`)
      p = { ...p, layers: p.layers.map((x) => (given.includes(x.id) ? fitCanvas(p, x, s.do as 'fill') : x)) }
      lines.push(s.do === 'fill' ? 'Fills the canvas.' : 'Fits into the canvas.')
    }
  }
  return { project: p, lines, rows: [...rows] }
}
export const CLIP_PRESETS = TRANSITIONS.map(([id]) => id)

export function dropLayers(p: Project, ids: string[]): Project {
  for (const id of ids) {
    const l = p.layers.find((x) => x.id === id)
    if (!l) throw new Error(`There is no layer with the id "${id}".`)
    if (l.locked) throw new Error(`The layer "${l.name}" is locked by the user.`)
  }
  return { ...p, layers: p.layers.filter((l) => !ids.includes(l.id)) }
}

export function changeCamera(p: Project, c: Any): { project: Project; notes: string[] } {
  const notes: string[] = []
  let camera = c.reset ? makeCamera() : p.camera
  const props = Object.fromEntries(CAM_PROPS.filter((k) => c[k] !== undefined).map((k) => [k, c[k] as number])) as Partial<Record<CamProp, number>>
  camera = { ...camera, props: { ...camera.props, ...props } }
  if (isObj(c.keyframes)) {
    const strange = Object.keys(c.keyframes).find((k) => !(CAM_PROPS as string[]).includes(k))
    if (strange) throw new Error(`The camera has no "${strange}". Use ${CAM_PROPS.join(', ')}.`)
    camera = withTracks(camera, c.keyframes as KeySpec, CAM_PROPS, p.duration, 'The camera', notes)
  }
  let project: Project = { ...p, camera }
  if (isObj(c.move)) {
    const m = c.move as { kind: CameraMove; strength?: number; time?: number }
    if (m.kind === 'beats' && !p.tempo && !p.markers.length) throw new Error('"beats" needs a beat or markers. Set them with set_project.')
    project = { ...project, camera: cameraMove(project, m.kind, m.time ?? 0, m.strength ?? 1) }
  }
  if (isObj(c.flight)) {
    const { layers: ids, ...o } = c.flight as Partial<Flight> & { layers: string[] }, layout = o.layout ?? 'keep'
    for (const id of ids) {
      const l = p.layers.find((x) => x.id === id)
      if (!l) throw new Error(`There is no layer with the id "${id}".`)
      if (l.pinned) throw new Error(`"${l.name}" is pinned to the screen, so the camera cannot fly to it.`)
      if (l.locked) throw new Error(`The layer "${l.name}" is locked by the user, and a flight can change its time or place.`)
    }
    project = buildFlight(project, ids, { layout, travel: o.travel ?? 0.6, fill: o.fill ?? 0.8, ease: o.ease ?? 'power(inOut,4)', overview: o.overview ?? false, stay: o.stay ?? true, from: o.from, to: o.to, asGiven: true })
  }
  const idle = Object.keys(props).filter((k) => project.camera.tracks[k as CamProp]?.length && !(isObj(c.keyframes) && k in c.keyframes))
  if (idle.length) notes.push(`The camera already has keyframes for ${idle.join(', ')}, which decide.`)
  return { project, notes }
}

export function changeProject(p: Project, c: Any): { project: Project; notes: string[] } {
  const notes: string[] = []
  let q: Project = { ...p, ...Object.fromEntries(['name', 'width', 'height', 'fps', 'duration'].filter((k) => c[k] !== undefined).map((k) => [k, c[k]])) }
  if (isObj(c.background)) {
    const { pattern, kind, ...rest } = c.background, old = p.background
    q = { ...q, background: { ...old, ...(rest.type === undefined && (rest.color2 !== undefined || kind !== undefined) && { type: 'gradient' as const }), ...rest, ...(kind !== undefined && { kind: kind === 'linear' ? undefined : (kind as 'radial') }), pattern: pattern === undefined ? old.pattern : part(pattern, old.pattern, () => PATTERN) } }
  }
  if (isObj(c.look)) q = { ...q, look: { ...p.look, ...c.look } }
  if (c.beat !== undefined) {
    const b = c.beat as { snap?: boolean; parts: Partial<typeof PART>[] } | null
    q = { ...q, tempo: b && { snap: b.snap ?? p.tempo?.snap ?? true, parts: b.parts.map((x) => ({ ...PART, ...x })).sort((x, y) => x.at - y.at) } }
  }
  if (Array.isArray(c.markers)) q = { ...q, markers: [...new Set(c.markers as number[])].sort((a, b) => a - b) }
  if (c.audio === null) q = { ...q, audio: null }
  else if (isObj(c.audio)) { if (!p.audio) throw new Error('The project has no music. Add it with add_files.'); q = { ...q, audio: { ...p.audio, ...c.audio } } }
  if (isObj(c.keyframes)) {
    const strange = Object.keys(c.keyframes).find((k) => !/^(background|look)\./.test(k))
    if (strange) throw new Error(`The project has no keyframes for "${strange}", only for "background.…" and "look.…".`)
    q = withTracks(q, c.keyframes as KeySpec, [], q.duration, 'The project', notes)
  }
  const late = q.layers.filter((l) => l.end > q.duration + 0.01).length
  if (late) notes.push(`${late} ${late === 1 ? 'layer ends' : 'layers end'} after the end of the project (${round(q.duration)} s).`)
  return { project: q, notes }
}

// Describing

const keysOut = (tracks: Partial<Record<string, Keyframe[]>>) => { const e = Object.entries(tracks).filter(([, k]) => k?.length); return e.length ? { keyframes: Object.fromEntries(e.map(([n, ks]) => [n, ks!.map((k) => ({ t: round(k.t), v: isColorPath(n) ? toHex(k.v) : round(k.v), ease: k.ease }))])) } : {} }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Leaves out the hidden state that a preset does not have. */
const plain = (s: object) => Object.fromEntries(Object.entries(s).filter(([k, v]) => k !== 'from' || v))
/** Every setting that is not as in a new layer, with the names that changeLayers takes. */
export function describeLayer(p: Project, l: Layer): Any {
  const { id, type, props, tracks, mask, more, nodes, assets: _a, ...rest } = l as Layer & Any
  const fresh = (l.type === 'text' ? makeText('') : l.type === 'shape' ? makeShape(l.shape) : l.type === 'video' ? makeVideo('', 0, 0, -1) : makeImage('', 0, 0)) as Layer & Any
  const out: Any = { id, type, name: l.name, start: round(l.start), end: round(l.end), ...(l.type === 'shape' && { shape: l.shape }) }
  for (const [k, v] of Object.entries(rest)) if (!(k in out) && !(k === 'row' && v === id) && !same(v, fresh[k])) out[k] = v
  for (const k of ['in', 'out'] as const) if (l[k]) out[k] = plain(l[k])
  for (const k of ANIM_PROPS) if (props[k] !== (fresh.props as Record<AnimProp, number>)[k]) out[k] = round(props[k])
  if (l.type === 'shape' && l.shape === 'path') out.nodes = scaleNodes(l.nodes, l.w, l.h).map((n) => Object.fromEntries(Object.entries(n).filter(([k, v]) => v || k === 'x' || k === 'y').map(([k, v]) => [k, Math.round(v * 10) / 10])))
  if (l.type === 'text' && l.path) { const { points, nodes: drawn, ...line } = l.path; out.path = l.path.kind === 'free' ? { ...line, points } : l.path.kind === 'drawn' ? { ...line, nodes: drawn } : line }
  if (more.length) out.more = more.map((m) => ({ phase: m.phase, motion: plain(m.spec) }))
  if (mask) { const w = p.layers.find((x) => x.row === mask.row); out.mask = w ? { layer: w.id, invert: mask.invert } : null }
  return { ...out, ...keysOut(tracks) }
}
/** One line for each layer: enough to know what is where. */
export function listLayers(p: Project, box: (l: Layer) => { w: number; h: number }): Any[] {
  return p.layers.map((l) => {
    const b = box(l), keyed = Object.keys(l.tracks).filter((k) => l.tracks[k]?.length)
    return {
      id: l.id, type: l.type, name: l.name, ...(l.type === 'text' ? { text: l.text, font: l.font, size: l.size } : l.type === 'shape' ? { shape: l.shape } : l.type === 'video' ? { asset: l.asset, trim: round(l.trim), speed: l.speed, ...(l.reverse && { reverse: true }), volume: l.muted ? 0 : l.volume, ...(l.soundOnly && { soundOnly: true }) } : {}), start: round(l.start), end: round(l.end), x: round(l.props.x), y: round(l.props.y),
      w: Math.round(b.w), h: Math.round(b.h), ...(l.in && { in: l.in.preset }), ...(l.loop && { loop: l.loop.preset }), ...(l.out && { out: l.out.preset }), ...(l.code && { code: l.code.name }), ...(keyed.length && { keyframes: keyed }), ...(l.row !== l.id && { row: l.row }),
      ...(!l.visible && { visible: false }), ...(l.locked && { locked: true }), ...(l.pinned && { pinned: true }),
    }
  })
}
export function describeProject(p: Project): Any {
  const cam = Object.fromEntries(CAM_PROPS.filter((k) => p.camera.props[k] !== makeCamera().props[k]).map((k) => [k, round(p.camera.props[k])])), empty = emptyProject()
  return {
    name: p.name, width: p.width, height: p.height, fps: p.fps, duration: round(p.duration), background: p.background, ...(!same(p.look, empty.look) && { look: p.look }), ...keysOut(p.tracks),
    camera: { ...cam, ...keysOut(p.camera.tracks as Animated<string>['tracks']) }, ...(p.tempo && { beat: p.tempo }), ...(p.markers.length && { markers: p.markers.length > 60 ? `${p.markers.length} markers, see get_beats` : p.markers.map(round) }),
    ...(p.audio && { audio: { name: p.assets[p.audio.asset]?.name, start: p.audio.start, trim: p.audio.trim, volume: p.audio.volume, fadeOut: p.audio.fadeOut } }),
    files: Object.entries(p.assets).map(([id, a]) => ({ id, name: a.name, kind: a.kind, ...(a.kind === 'video' && { length: round(a.length ?? 0), ...(a.w && { w: a.w, h: a.h }), sound: !!a.sound }) })),
  }
}
