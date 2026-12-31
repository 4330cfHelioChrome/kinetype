import { makeAnim, makeLoop } from './presets'
import { makePath } from './curve'
import { makeCopies, makeDepth, makeMark, makeSplit } from './effects'
import { PATTERN } from './look'
import { COUNTER } from './text'
import { PART } from './tempo'
import { pathName } from './paths'
import { node } from './pen'
import { makeBit } from './bits'
import { isPicture, NO_ADJUST, NO_CROP } from './clip'
import { isVideoKey } from './pack'
import { ANIM_PROPS, CAM_PROPS, type AnimProp, type Camera, type CamProp, type CodeSpec, type Extra, type ImageLayer, type Keyframe, type Layer, type Paint, type PathNode, type Project, type ShapeKind, type ShapeLayer, type Tempo, type TextLayer, type VideoLayer } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)
export const REST_PROPS: Record<AnimProp, number> = { x: 0, y: 0, z: 0, scale: 1, sx: 1, sy: 1, rotation: 0, skew: 0, opacity: 1, blur: 0, tracking: 0, bend: 120, along: 0, mix: 0, fx: 1, trimStart: 0, trimEnd: 1, trimShift: 0 }

export const REST_CAMERA: Record<CamProp, number> = { x: 0, y: 0, z: 0, zoom: 1, rotation: 0, shake: 0, dof: 0, focus: 0 }
export const makeCamera = (): Camera => ({ props: { ...REST_CAMERA }, tracks: {} })

type Over<L> = Partial<Omit<L, 'props'>> & { props?: Partial<Record<AnimProp, number>> }
function base(name: string, o: Over<Layer>) {
  const id = uid()
  return {
    id, name, row: id, start: 0, end: 4, visible: true, locked: false, pinned: false, tracks: {},
    in: null, loop: null, out: null, more: [], code: null, blend: 'source-over' as const, shadow: null, depth: null, split: null, copies: null, mask: null, choppy: 0, tint: '#ffd23f',
    ...o, props: { ...REST_PROPS, ...o.props },
  }
}
export const makeText = (text: string, o: Over<TextLayer> = {}): TextLayer => ({
  ...base('Text', o as Over<Layer>), type: 'text', text, font: 'Inter', size: 160, weight: 800, italic: false, align: 'center', lineHeight: 1.15,
  fill: { color: '#ffffff', color2: null, angle: 90 }, stroke: '#000000', strokeWidth: 0, accent: null, path: null, mark: null, counter: null, letters: 'as', bits: {}, ...strip(o),
} as TextLayer)
export const makeShape = (shape: ShapeKind, o: Over<ShapeLayer> = {}): ShapeLayer => ({
  ...base(shape[0].toUpperCase() + shape.slice(1), o as Over<Layer>), type: 'shape', shape, w: shape === 'arrow' ? 600 : 400, h: shape === 'line' ? 1 : shape === 'arrow' ? 260 : 400, radius: shape === 'bubble' ? 60 : 0,
  points: shape === 'polygon' ? 6 : 5, nodes: [], closed: true, fill: { color: '#ffffff', color2: null, angle: 90 }, stroke: '#ffffff', strokeWidth: shape === 'line' ? 8 : 0, dash: 0, gap: 20, march: 0, round: false, ...strip(o),
} as ShapeLayer)
export const makeImage = (asset: string, w: number, h: number, o: Over<ImageLayer> = {}): ImageLayer =>
  ({ ...base('Image', o as Over<Layer>), type: 'image', asset, w, h, radius: 0, crop: null, adjust: null, ...strip(o) } as ImageLayer)
export const makeVideo = (asset: string, w: number, h: number, length: number, o: Over<VideoLayer> = {}): VideoLayer =>
  ({ ...base('Video', o as Over<Layer>), type: 'video', asset, w, h, radius: 0, crop: null, adjust: null, length, trim: 0, speed: 1, reverse: false, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, keepPitch: true, soundOnly: false, ...strip(o) } as VideoLayer)
function strip<T extends object>(o: T) {
  const { props: _p, ...rest } = o as T & { props?: unknown }
  return rest
}

export const emptyProject = (o: Partial<Project> = {}): Project => ({
  version: 1, name: 'Untitled', width: 1920, height: 1080, fps: 60, duration: 5,
  background: { type: 'solid', color: '#101216', color2: '#2b3a55', angle: 90, pattern: null }, look: { grain: 0, vignette: 0, scanlines: 0 }, tracks: {}, layers: [], camera: makeCamera(), audio: null, markers: [], tempo: null, assets: {}, ...o,
})

/** Drops embedded files that nothing refers to any more. Fonts stay: the user added them on purpose. */
export function pruneAssets(p: Project): Project {
  const used = new Set(p.layers.flatMap((l) => (isPicture(l) ? [l.asset] : [])))
  if (p.audio) used.add(p.audio.asset)
  return { ...p, assets: Object.fromEntries(Object.entries(p.assets).filter(([id, a]) => a.kind === 'font' || used.has(id))) }
}

const UNITS = ['char', 'word', 'line', 'layer']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Reads a group of settings. Missing or broken ones get the default, which also tells the type. Null stays null. */
function group<T extends object>(raw: unknown, def: T): T | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  return Object.fromEntries(Object.entries(def).map(([k, d]) => { const v = r[k]; return [k, d === null ? (typeof v === 'string' ? v : null) : typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v)) ? v : d] })) as T
}

function readTempo(raw: Partial<Tempo> | null | undefined): Tempo | null {
  const list = Array.isArray(raw?.parts) ? raw.parts : [], lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
  const parts = list.flatMap((r) => { const p = group(r, PART); return p ? [{ at: Math.max(0, p.at), bpm: lim(p.bpm, 20, 400), beats: lim(Math.round(p.beats), 1, 32), unit: [1, 2, 4, 8, 16].includes(p.unit) ? p.unit : 4, div: lim(Math.round(p.div), 0, 8), swing: lim(p.swing, 0, 1), hits: p.hits }] : [] })
  return parts.length ? { snap: raw!.snap !== false, parts: parts.sort((a, b) => a.at - b.at) } : null
}

/** Keeps the keyframes that this version knows and that are whole. */
const readTracks = (raw: unknown, props: readonly string[]): Partial<Record<string, Keyframe[]>> => Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([n, ks]) => (props.includes(n) || pathName(n)) && Array.isArray(ks) && ks.length && ks.every((k) => isNum(k?.t) && isNum(k?.v))))
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const readMid = <P extends Partial<Pick<Paint, 'mid' | 'kind'>>>(p: P): P => ({ ...p, mid: Array.isArray(p.mid) ? p.mid.filter((s) => isNum(s?.at) && isColor(s?.color)) : undefined, kind: ['radial', 'conic'].includes(p.kind!) ? p.kind : undefined })
const readNodes = (raw: unknown): PathNode[] => (Array.isArray(raw) ? raw.flatMap((n) => { const q = group(n, node(0, 0)); return q ? [q] : [] }) : [])
const readMotion = <T extends { amount?: number; from?: unknown }>(s: T) => ({ ...s, amount: s.amount ?? 1, from: s.from ?? null })
const readMore = (raw: unknown): Extra[] => (Array.isArray(raw) ? raw.flatMap((m): Extra[] => (!m?.spec || typeof m.spec.preset !== 'string' ? [] : m.phase === 'loop' ? [{ phase: 'loop', spec: { ...makeLoop(m.spec.preset), ...m.spec } }] : m.phase === 'in' || m.phase === 'out' ? [{ phase: m.phase, spec: readMotion({ ...makeAnim(m.spec.preset), ...m.spec }) }] : [])) : [])

/** Reads a project file. Missing optional fields get defaults, so files of older versions keep opening. */
export function parseProject(json: string): Project {
  let raw: Project
  try { raw = JSON.parse(json) } catch { throw new Error('This file is not a Kinetype project.') }
  if (!raw || raw.version !== 1 || !Array.isArray(raw.layers) || ![raw.width, raw.height, raw.fps, raw.duration].every((v) => isNum(v) && v > 0))
    throw new Error('This file is not a Kinetype project.')
  // A note of the desktop edition for itself, see files.ts.
  delete (raw as { savedAs?: string }).savedAs
  const layers = raw.layers.map((l): Layer => {
    const full = l.type === 'text' ? makeText('', l) : l.type === 'shape' ? makeShape(l.shape, l) : l.type === 'image' ? makeImage(l.asset, l.w, l.h, l) : l.type === 'video' ? makeVideo(l.asset, l.w, l.h, l.length, l) : null
    if (!full || !isNum(full.start) || !isNum(full.end)) throw new Error('This project contains a layer that cannot be read.')
    for (const p of ANIM_PROPS) if (!isNum(full.props[p])) full.props[p] = REST_PROPS[p]
    // Fields that version 0.1 did not have.
    for (const k of ['in', 'out'] as const) { const s = full[k]; if (s) full[k] = { ...s, amount: s.amount ?? 1, from: s.from ?? null } }
    full.tracks = readTracks(full.tracks, ANIM_PROPS)
    full.more = readMore(full.more)
    if (isPicture(full)) { full.crop = group(full.crop, NO_CROP); full.adjust = group(full.adjust, NO_ADJUST) }
    if (full.type === 'video') {
      const rest = makeVideo('', 1, 1, 0) as unknown as Record<string, unknown>, own = full as unknown as Record<string, unknown>
      for (const k of ['w', 'h', 'length', 'trim', 'speed', 'volume', 'fadeIn', 'fadeOut', 'radius']) if (!isNum(own[k]) || (own[k] as number) < 0) own[k] = rest[k]
    }
    if (!isPicture(full) && full.fill) full.fill = readMid(full.fill)
    if (full.type === 'shape') full.nodes = readNodes(full.nodes)
    const c = full.code as Partial<CodeSpec> | null | undefined
    full.code = c && typeof c.source === 'string' ? { name: String(c.name ?? 'Code'), source: c.source, unit: UNITS.includes(c.unit!) ? c.unit! : 'char', values: Object.fromEntries(Object.entries(c.values ?? {}).filter(([, v]) => isNum(v))), offset: isNum(c.offset) ? c.offset : 0 } : null
    full.depth = group(full.depth, makeDepth(100))
    full.split = group(full.split, makeSplit(100))
    full.copies = group(full.copies, makeCopies(100))
    full.mask = group(full.mask, { row: '', invert: false })
    if (!isNum(full.choppy)) full.choppy = 0
    if (full.type === 'text') { full.mark = group(full.mark, makeMark('highlight', 100)); full.counter = group(full.counter, COUNTER)
      full.bits = Object.fromEntries(Object.entries(full.bits ?? {}).flatMap(([i, b]) => { const q = /^\d+$/.test(i) && group(b, makeBit()); return q ? [[i, q]] : [] }))
      if (full.path) full.path = { ...full.path, lift: Number(full.path.lift) || 0 }
      if (full.path?.nodes) full.path = { ...full.path, nodes: readNodes(full.path.nodes) }
    }
    return full
  })
  const camera = { props: { ...REST_CAMERA, ...raw.camera?.props }, tracks: raw.camera?.tracks ?? {} }
  for (const p of CAM_PROPS) if (!isNum(camera.props[p])) camera.props[p] = REST_CAMERA[p]
  const empty = emptyProject()
  for (const a of Object.values(raw.assets ?? {})) if (a?.kind === 'video' && !isVideoKey(a.data)) throw new Error('This project contains a video that cannot be read.')
  return { ...empty, ...raw, tracks: readTracks(raw.tracks, []), background: { ...readMid({ ...empty.background, ...raw.background }), pattern: group(raw.background?.pattern, PATTERN) }, look: group(raw.look, empty.look) ?? empty.look, layers, camera, assets: raw.assets ?? {}, markers: (raw.markers ?? []).filter(isNum), tempo: readTempo(raw.tempo) }
}

/** `peek` is a moment that shows the template well. */
export interface Template { id: string; name: string; note: string; peek: number; make: () => Project }
const key = (t: number, v: number, ease = 'expoOut') => ({ t, v, ease })
const solid = (color: string) => ({ color, color2: null, angle: 90 })
const bg = (color: string, color2?: string) => ({ type: color2 ? 'gradient' as const : 'solid' as const, color, color2: color2 ?? color, angle: 60, pattern: null })

export const TEMPLATES: Template[] = [
  { id: 'blank', name: 'Blank', note: 'Empty 1920 × 1080 canvas', peek: 0, make: () => emptyProject() },
  { id: 'title', name: 'Bold title', note: 'Letters rise out of a mask', peek: 1.5, make: () => emptyProject({
    name: 'Bold title', duration: 4, background: bg('#e8432e'), layers: [
      makeShape('rect', { name: 'Bar', w: 1500, h: 12, start: 0.2, props: { y: 190 }, fill: solid('#111111'), in: { ...makeAnim('wipe'), duration: 0.9 }, out: makeAnim('wipe') }),
      makeText('MAKE IT MOVE', { font: 'Anton', weight: 400, size: 330, fill: solid('#111111'), in: makeAnim('rise'), out: { ...makeAnim('fall'), order: 'reverse', stagger: 0.02, duration: 0.5 } }),
      makeText('a short film about type', { name: 'Subtitle', size: 54, weight: 400, start: 0.7, props: { y: 260 }, fill: solid('#111111'), in: makeAnim('up'), out: makeAnim('fade') }),
    ] }) },
  { id: 'flight', name: 'Camera flight', note: 'The camera flies from word to word', peek: 6.9, make: () => {
    const word = (t: string, x: number, y: number, rotation: number, size: number, color = '#f2efe6') => makeText(t, { name: t, font: 'Anton', weight: 400, size, end: 7, props: { x, y, rotation }, fill: solid(color) })
    const layers = [word('THE', -700, -330, 0, 200), word('CAMERA', 60, -290, 0, 330), word('TURNS', 890, 60, 90, 300, '#ff8a5c'), word('ZOOMS', 160, 80, 0, 420), word('and', -610, -40, -90, 170, '#ff8a5c'), word('FLIES', 60, 470, 0, 330)]
    // Position and zoom that put each word straight and large in the frame.
    const stops = [[-700, -330, 4, 0], [60, -290, 2, 0], [890, 60, 2.2, 90], [160, 80, 2.1, 0], [-610, -40, 5.6, -90], [60, 470, 2.2, 0], [130, 90, 0.8, 0]]
    const track = (n: number) => stops.flatMap((s, i) => (i ? [key(i * 0.9 - 0.25, stops[i - 1][n], 'power(inOut,4)')] : []).concat(key(i ? i * 0.9 + 0.25 : 0, s[n], 'power(inOut,4)')))
    return emptyProject({ name: 'Camera flight', duration: 7, background: bg('#1b2a41'), layers, camera: { props: { ...REST_CAMERA }, tracks: { x: track(0), y: track(1), zoom: track(2), rotation: track(3) } } })
  } },
  { id: 'badge', name: 'Round badge', note: 'Text turning on a circle, seamless', peek: 0.6, make: () => emptyProject({
    name: 'Round badge', width: 1080, height: 1080, fps: 30, duration: 6, background: bg('#f0c419'), layers: [
      makeShape('ellipse', { name: 'Disc', w: 520, h: 520, end: 6, fill: solid('#1d1d1b') }),
      makeText('NEW', { name: 'Center', font: 'Archivo Black', weight: 400, size: 170, end: 6, fill: solid('#f0c419'), loop: { ...makeLoop('pulse'), speed: 0.5 } }),
      // Close the circle gives this radius, so the ends of the text meet.
      makeText('NOW SHOWING ✦ NOW SHOWING ✦ NOW SHOWING ✦ ', { name: 'Ring', font: 'Archivo Black', weight: 400, size: 88, end: 6, fill: solid('#1d1d1b'), path: { ...makePath('circle', 88), radius: 417 }, tracks: { along: [key(0, 0, 'linear'), key(6, Math.PI * 2 * 417, 'linear')] } }),
    ] }) },
  { id: 'words', name: 'Word by word', note: 'One word at a time, slammed in', peek: 1.7, make: () => emptyProject({
    name: 'Word by word', duration: 3.6, background: bg('#f4d03f'), layers: ['SAY', 'IT', 'LOUD', 'AND', 'CLEAR'].map((w, i, a) =>
      makeText(w, { name: w, row: 'words', font: 'Archivo Black', weight: 400, size: w.length > 4 ? 400 : 480, fill: solid('#141414'), start: i * 0.6, end: i === a.length - 1 ? 3.6 : (i + 1) * 0.6, in: { ...makeAnim('slam'), duration: 0.2 }, tracks: { scale: [key(0.2, 1, 'linear'), key(1.2, 1.08, 'linear')] } })) }) },
  { id: 'lower', name: 'Lower third', note: 'Name and role, transparent background', peek: 1.8, make: () => emptyProject({
    name: 'Lower third', duration: 5, background: { ...bg('#000000'), type: 'transparent' }, layers: [
      makeShape('rect', { name: 'Plate', w: 760, h: 170, end: 5, props: { x: -480, y: 330 }, fill: solid('#101216'), in: makeAnim('wipe'), out: makeAnim('wipe') }),
      makeShape('rect', { name: 'Accent', w: 14, h: 170, end: 5, props: { x: -867, y: 330 }, fill: solid('#7ab8a3'), in: makeAnim('rise'), out: makeAnim('fall') }),
      makeText('Your Name', { name: 'Name', size: 72, weight: 700, start: 0.35, end: 4.8, align: 'left', props: { x: -830, y: 300 }, in: makeAnim('rise'), out: makeAnim('fade') }),
      makeText('Role or place', { name: 'Role', size: 38, weight: 400, start: 0.6, end: 4.7, align: 'left', props: { x: -830, y: 375 }, fill: solid('#b9c0cc'), in: makeAnim('up'), out: makeAnim('fade') }),
    ] }) },
  { id: 'logo', name: 'Logo intro', note: 'Outline draws itself, then fills', peek: 2, make: () => emptyProject({
    name: 'Logo intro', duration: 4, background: bg('#0b1d3a', '#2a5ea8'), layers: [
      makeShape('polygon', { name: 'Mark', w: 330, h: 330, props: { y: -110 }, fill: null, stroke: '#ffffff', strokeWidth: 14, in: makeAnim('draw'), out: makeAnim('fade'), tracks: { rotation: [key(0, -120), key(1.8, 0)] } }),
      makeText('studio', { font: 'Space Grotesk', weight: 700, size: 150, start: 0.8, props: { y: 200 }, in: makeAnim('gather'), out: makeAnim('fade'), tracks: { tracking: [key(0, 60), key(1.6, 4)] } }),
    ] }) },
  { id: 'lyric', name: 'Lyric video', note: 'Karaoke fill, vertical 9:16', peek: 1.2, make: () => emptyProject({
    name: 'Lyric video', width: 1080, height: 1920, duration: 8, background: bg('#241338', '#7a2e6f'), layers: ['Add your\nmusic', 'then open\nLyrics', 'and tap\nalong', '노래에 맞춰\n탭하면 완성'].map((s, i) =>
      makeText(s, { name: s.split('\n')[0], row: 'lyrics', font: 'Black Han Sans', weight: 400, size: 190, start: i * 2, end: (i + 1) * 2, in: { ...makeAnim('up'), stagger: 0.05 }, loop: makeLoop('karaoke'), out: { ...makeAnim('fade'), duration: 0.2, stagger: 0 } })) }) },
  { id: 'loop', name: 'Seamless loop', note: 'Waving outline type, good as a GIF', peek: 0.6, make: () => emptyProject({
    name: 'Seamless loop', width: 1080, height: 1080, fps: 30, duration: 2, background: bg('#0f5c4a'), layers: [-330, -110, 110, 330].map((y, i) =>
      makeText('AGAIN', { name: `Again ${i + 1}`, font: 'Archivo Black', weight: 400, size: 230, end: 2, props: { y }, fill: i === 1 ? solid('#f3e9d2') : null, stroke: '#f3e9d2', strokeWidth: i === 1 ? 0 : 2, loop: { ...makeLoop('wave'), speed: 0.5, stagger: 0.09 } })) }) },
  { id: 'count', name: 'Big number', note: 'A number counts up inside a ring', peek: 2.4, make: () => emptyProject({
    name: 'Big number', width: 1080, height: 1080, duration: 4, background: { ...bg('#10231c'), pattern: { kind: 'dots', color: '#7ab8a3', opacity: 0.16, size: 60, speed: 20, angle: 45 } }, layers: [
      makeShape('ellipse', { name: 'Track', w: 760, h: 760, fill: null, stroke: '#1f3d32', strokeWidth: 44, in: makeAnim('fade'), out: makeAnim('fade') }),
      makeShape('ellipse', { name: 'Ring', w: 760, h: 760, fill: null, stroke: '#9be3c4', strokeWidth: 44, round: true, tracks: { trimEnd: [key(0.2, 0, 'power(out,3)'), key(2.2, 0.87)] }, out: makeAnim('fade') }),
      makeText('{n}%', { name: 'Number', font: 'Archivo Black', weight: 400, size: 230, props: { y: -20 }, counter: { ...COUNTER, to: 87, delay: 0.2 }, in: { ...makeAnim('fade'), unit: 'layer' }, out: makeAnim('fade') }),
      makeText('say yes', { name: 'Caption', size: 64, weight: 700, start: 0.8, props: { y: 140 }, fill: solid('#9be3c4'), in: makeAnim('up'), out: makeAnim('fade') }),
    ] }) },
  { id: 'quote', name: 'Highlighted quote', note: 'A marker runs over the key words', peek: 2.6, make: () => emptyProject({
    name: 'Highlighted quote', width: 1080, height: 1350, duration: 5, background: bg('#f3efe4'), look: { grain: 0.18, vignette: 0, scanlines: 0 }, layers: [
      makeText('Good type\nis *invisible*.\nGreat type\n*moves you*.', { name: 'Quote', font: 'Playfair Display', weight: 800, size: 150, end: 5, props: { y: -40 }, fill: solid('#1b1b1b'), accent: '#1b1b1b', mark: makeMark('highlight', 150, { words: true, delay: 1, size: 0.8 }), in: { ...makeAnim('up'), stagger: 0.08 }, out: makeAnim('fade') }),
      makeText('your name', { name: 'Author', size: 44, weight: 400, start: 1.8, end: 5, props: { y: 430 }, fill: solid('#1b1b1b'), in: makeAnim('fade'), out: makeAnim('fade') }),
    ] }) },
  { id: 'block', name: '3D pop', note: 'Letters with depth over turning rays', peek: 1.4, make: () => emptyProject({
    name: '3D pop', duration: 3, background: { ...bg('#ffb400'), pattern: { kind: 'rays', color: '#ffffff', opacity: 0.25, size: 80, speed: 40, angle: 0 } }, layers: [
      makeText('POP!', { font: 'Archivo Black', weight: 400, size: 460, end: 3, props: { rotation: -6 }, fill: solid('#ffffff'), stroke: '#1b1464', strokeWidth: 10, depth: makeDepth(460, { size: 60, color: '#1b1464' }), in: makeAnim('elastic'), loop: { ...makeLoop('jelly'), speed: 0.8 } }),
    ] }) },
  { id: 'glitch', name: 'Glitch title', note: 'Split colors, scan lines and noise', peek: 1.6, make: () => emptyProject({
    name: 'Glitch title', duration: 4, background: bg('#07080c'), look: { grain: 0.3, vignette: 0.6, scanlines: 0.35 }, layers: [
      makeText('NO SIGNAL', { font: 'Archivo Black', weight: 400, size: 250, split: makeSplit(250, { size: 9, jitter: 1 }), in: makeAnim('glitch'), loop: makeLoop('twitch'), out: makeAnim('glitch') }),
      makeText('please stand by', { name: 'Subtitle', font: 'JetBrains Mono', weight: 400, size: 46, start: 0.9, props: { y: 210 }, fill: solid('#18e0ff'), in: makeAnim('type'), out: makeAnim('fade') }),
    ] }) },
  { id: 'window', name: 'Color in letters', note: 'Moving stripes seen through text', peek: 1.5, make: () => {
    const text = makeText('SUMMER', { name: 'Window', font: 'Anton', weight: 400, size: 560, end: 4, in: { ...makeAnim('rise'), stagger: 0.06 }, out: { ...makeAnim('fall'), stagger: 0.03 } })
    const band = (color: string, i: number) => makeShape('rect', { name: `Stripe ${i + 1}`, w: 2400, h: 130, end: 4, fill: solid(color), props: { rotation: -14 }, mask: { row: text.row, invert: false }, tracks: { y: [key(0, i * 130 - 420, 'linear'), key(4, i * 130 - 290, 'linear')] } })
    return emptyProject({ name: 'Color in letters', background: bg('#fdf3dc'), duration: 4, layers: [text, ...['#e8432e', '#ff8a3c', '#ffd23f', '#38b48b', '#2a7de1', '#7a3fb8', '#e8432e', '#ff8a3c'].map(band)] })
  } },
  { id: 'trail', name: 'Echo word', note: 'Outlined copies follow the motion', peek: 1.5, make: () => emptyProject({
    name: 'Echo word', duration: 4, background: bg('#1d1a39', '#451952'), layers: [
      makeText('REPEAT', { font: 'Anton', weight: 400, size: 300, end: 4, fill: solid('#f8d9b0'), copies: makeCopies(300, { count: 8, y: 0, delay: 0.07, fade: 0.82, outline: true, color: '#e8bcb9' }), tracks: { y: [key(0, -300, 'power(inOut,3)'), key(2, 300, 'power(inOut,3)'), key(4, -300)], x: [key(0, -300, 'power(inOut,2)'), key(1, 300, 'power(inOut,2)'), key(3, -300, 'power(inOut,2)'), key(4, -300)] } }),
    ] }) },
]
