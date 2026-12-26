import { makeAnim, makeLoop } from './presets'
import { makePath } from './curve'
import { ANIM_PROPS, CAM_PROPS, type AnimProp, type Camera, type CamProp, type CodeSpec, type ImageLayer, type Layer, type Project, type ShapeKind, type ShapeLayer, type TextLayer } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)
export const REST_PROPS: Record<AnimProp, number> = { x: 0, y: 0, z: 0, scale: 1, sx: 1, sy: 1, rotation: 0, skew: 0, opacity: 1, blur: 0, tracking: 0, bend: 120, along: 0 }

export const REST_CAMERA: Record<CamProp, number> = { x: 0, y: 0, z: 0, zoom: 1, rotation: 0, shake: 0, dof: 0, focus: 0 }
export const makeCamera = (): Camera => ({ props: { ...REST_CAMERA }, tracks: {} })

type Over<L> = Partial<Omit<L, 'props'>> & { props?: Partial<Record<AnimProp, number>> }
function base(name: string, o: Over<Layer>) {
  const id = uid()
  return {
    id, name, row: id, start: 0, end: 4, visible: true, locked: false, pinned: false, tracks: {},
    in: null, loop: null, out: null, code: null, blend: 'source-over' as const, shadow: null,
    ...o, props: { ...REST_PROPS, ...o.props },
  }
}
export const makeText = (text: string, o: Over<TextLayer> = {}): TextLayer => ({
  ...base('Text', o as Over<Layer>), type: 'text', text, font: 'Inter', size: 160, weight: 800, italic: false, align: 'center', lineHeight: 1.15,
  fill: { color: '#ffffff', color2: null, angle: 90 }, stroke: '#000000', strokeWidth: 0, accent: null, path: null, ...strip(o),
} as TextLayer)
export const makeShape = (shape: ShapeKind, o: Over<ShapeLayer> = {}): ShapeLayer => ({
  ...base(shape[0].toUpperCase() + shape.slice(1), o as Over<Layer>), type: 'shape', shape, w: 400, h: shape === 'line' ? 1 : 400, radius: 0,
  points: shape === 'polygon' ? 6 : 5, fill: { color: '#ffffff', color2: null, angle: 90 }, stroke: '#ffffff', strokeWidth: shape === 'line' ? 8 : 0, ...strip(o),
} as ShapeLayer)
export const makeImage = (asset: string, w: number, h: number, o: Over<ImageLayer> = {}): ImageLayer =>
  ({ ...base('Image', o as Over<Layer>), type: 'image', asset, w, h, ...strip(o) } as ImageLayer)
function strip<T extends object>(o: T) {
  const { props: _p, ...rest } = o as T & { props?: unknown }
  return rest
}

export const emptyProject = (o: Partial<Project> = {}): Project => ({
  version: 1, name: 'Untitled', width: 1920, height: 1080, fps: 60, duration: 5,
  background: { type: 'solid', color: '#101216', color2: '#2b3a55', angle: 90 }, layers: [], camera: makeCamera(), audio: null, markers: [], assets: {}, ...o,
})

/** Drops embedded files that nothing refers to any more. Fonts stay: the user added them on purpose. */
export function pruneAssets(p: Project): Project {
  const used = new Set(p.layers.flatMap((l) => (l.type === 'image' ? [l.asset] : [])))
  if (p.audio) used.add(p.audio.asset)
  return { ...p, assets: Object.fromEntries(Object.entries(p.assets).filter(([id, a]) => a.kind === 'font' || used.has(id))) }
}

const UNITS = ['char', 'word', 'line', 'layer']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Reads a project file. Missing optional fields get defaults, so files of older versions keep opening. */
export function parseProject(json: string): Project {
  let raw: Project
  try { raw = JSON.parse(json) } catch { throw new Error('This file is not a Kinetype project.') }
  if (!raw || raw.version !== 1 || !Array.isArray(raw.layers) || ![raw.width, raw.height, raw.fps, raw.duration].every((v) => isNum(v) && v > 0))
    throw new Error('This file is not a Kinetype project.')
  const layers = raw.layers.map((l): Layer => {
    const full = l.type === 'text' ? makeText('', l) : l.type === 'shape' ? makeShape(l.shape, l) : l.type === 'image' ? makeImage(l.asset, l.w, l.h, l) : null
    if (!full || !isNum(full.start) || !isNum(full.end)) throw new Error('This project contains a layer that cannot be read.')
    for (const p of ANIM_PROPS) if (!isNum(full.props[p])) full.props[p] = REST_PROPS[p]
    // Fields that version 0.1 did not have.
    for (const k of ['in', 'out'] as const) { const s = full[k]; if (s) full[k] = { ...s, amount: s.amount ?? 1, from: s.from ?? null } }
    const c = full.code as Partial<CodeSpec> | null | undefined
    full.code = c && typeof c.source === 'string' ? { name: String(c.name ?? 'Code'), source: c.source, unit: UNITS.includes(c.unit!) ? c.unit! : 'char', values: Object.fromEntries(Object.entries(c.values ?? {}).filter(([, v]) => isNum(v))), offset: isNum(c.offset) ? c.offset : 0 } : null
    return full
  })
  const camera = { props: { ...REST_CAMERA, ...raw.camera?.props }, tracks: raw.camera?.tracks ?? {} }
  for (const p of CAM_PROPS) if (!isNum(camera.props[p])) camera.props[p] = REST_CAMERA[p]
  return { ...emptyProject(), ...raw, layers, camera, assets: raw.assets ?? {}, markers: (raw.markers ?? []).filter(isNum) }
}

/** `peek` is a moment that shows the template well. */
export interface Template { id: string; name: string; note: string; peek: number; make: () => Project }
const key = (t: number, v: number, ease = 'expoOut') => ({ t, v, ease })
const solid = (color: string) => ({ color, color2: null, angle: 90 })
const bg = (color: string, color2?: string) => ({ type: color2 ? 'gradient' as const : 'solid' as const, color, color2: color2 ?? color, angle: 60 })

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
]
