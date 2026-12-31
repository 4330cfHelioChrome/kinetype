import { beatsOf } from './tempo'
import { propAt, setKey, withKeys } from './keyframes'
import { rand } from './presets'
import { layerBox, type Box } from './render'
import type { AnimProp, Camera, CamProp, Keyframe, Layer, Project } from './types'

/** Distance from the camera to the plane where depth 0 has its real size. */
export const FOCAL = 1000

export interface View { x: number; y: number; z: number; zoom: number; rotation: number; dof: number; focus: number }

/** Smooth noise in -1..1. */
function noise(t: number, seed: number) {
  const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f)
  return (rand(i, seed) * (1 - s) + rand(i + 1, seed) * s) * 2 - 1
}

export function viewAt(cam: Camera, t: number): View {
  const v = (p: CamProp) => propAt(cam, p, t), shake = v('shake'), zoom = Math.max(0.001, v('zoom'))
  const n = (seed: number) => (shake ? noise(t * 9, seed) * shake : 0)
  return { x: v('x') + n(1) / zoom, y: v('y') + n(2) / zoom, z: v('z'), zoom, rotation: v('rotation') + n(3) * 0.03, dof: v('dof'), focus: v('focus') }
}

export interface Pose { x: number; y: number; r: number; s: number; cam: number; alpha: number; blur: number }
/** Where a layer lands on the frame. x and y are in project pixels from the top left. Null when it is behind the camera. */
export function poseOf(p: Project, l: Layer, time: number, view: View): Pose | null {
  const t = time - l.start, x = propAt(l, 'x', t), y = propAt(l, 'y', t), r = propAt(l, 'rotation', t), s = propAt(l, 'scale', t)
  if (l.pinned) return { x: p.width / 2 + x, y: p.height / 2 + y, r, s, cam: 1, alpha: 1, blur: 0 }
  const z = propAt(l, 'z', t), dist = FOCAL + z - view.z
  if (dist < 40) return null
  const cam = (view.zoom * FOCAL) / dist, a = (-view.rotation * Math.PI) / 180, dx = (x - view.x) * cam, dy = (y - view.y) * cam
  return {
    x: p.width / 2 + dx * Math.cos(a) - dy * Math.sin(a), y: p.height / 2 + dx * Math.sin(a) + dy * Math.cos(a), r: r - view.rotation, s: s * cam, cam,
    // Layers fade while they pass the lens instead of vanishing at full size.
    alpha: Math.min(1, (dist - 40) / 200), blur: view.dof ? (view.dof * Math.abs(z - view.z - view.focus)) / 100 : 0,
  }
}

/** Back to front: farther layers first. Layers of the same depth keep the order of the timeline. */
export function drawOrder(p: Project, time: number): Layer[] {
  const z = (l: Layer) => (l.pinned ? 0 : propAt(l, 'z', time - l.start))
  return p.layers.some((l) => z(l) !== 0) ? [...p.layers].sort((a, b) => z(b) - z(a)) : p.layers
}

type Target = Pick<View, 'x' | 'y' | 'z' | 'zoom' | 'rotation'>
const TARGET: (keyof Target)[] = ['x', 'y', 'z', 'zoom', 'rotation']

/** Camera position that shows a layer straight and as large as `fill` (share of the frame) allows. */
export function frameLayer(p: Project, l: Layer, fill: number, time = l.start): Target {
  const t = Math.min(l.end, Math.max(l.start, time)) - l.start, at = (n: AnimProp) => propAt(l, n, t), b = layerBox(l, t), s = Math.max(0.001, Math.abs(at('scale'))), a = (at('rotation') * Math.PI) / 180
  const cx = (b.x + b.w / 2) * s, cy = (b.y + b.h / 2) * s
  return {
    x: at('x') + cx * Math.cos(a) - cy * Math.sin(a), y: at('y') + cx * Math.sin(a) + cy * Math.cos(a), z: at('z'), rotation: at('rotation'),
    zoom: Math.min(20, fill * Math.min(p.width / Math.max(1, b.w * s), p.height / Math.max(1, b.h * s))),
  }
}

/** Bounds of all layers in the scene, without the camera. */
export function sceneBox(layers: Layer[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const l of layers) {
    const b = layerBox(l), a = (l.props.rotation * Math.PI) / 180, s = l.props.scale, k = FOCAL / Math.max(40, FOCAL + l.props.z)
    for (const [px, py] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const x = (l.props.x + (px * Math.cos(a) - py * Math.sin(a)) * s) * k, y = (l.props.y + (px * Math.sin(a) + py * Math.cos(a)) * s) * k
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    }
  }
  return x1 >= x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }
}
export function frameAll(p: Project, layers: Layer[], fill = 0.86): Target {
  const b = sceneBox(layers)
  return { x: b.x + b.w / 2, y: b.y + b.h / 2, z: 0, rotation: 0, zoom: Math.min(20, fill * Math.min(p.width / Math.max(1, b.w), p.height / Math.max(1, b.h))) }
}

export function keyTarget(cam: Camera, t: number, to: Target, ease: string): Camera {
  let out = cam
  for (const k of TARGET) {
    const keys = setKey(out.tracks[k] ?? [], t, to[k], ease)
    out = withKeys<CamProp, Camera>(out, k, keys, to[k])
  }
  return out
}

export type FlightLayout = 'keep' | 'row' | 'stairs' | 'tumble' | 'spiral' | 'depth'
export interface Flight { layout: FlightLayout; travel: number; fill: number; ease: string; overview: boolean; stay: boolean; /** Seconds of the project. Before and after, the camera is as it was. */ from?: number; to?: number; /** Visits layers that begin together in the order of the ids. */ asGiven?: boolean }

/** Spreads layers over the scene so that the camera has somewhere to go. */
export function arrange(layers: Layer[], layout: FlightLayout): Layer[] {
  if (layout === 'keep') return layers
  let x = 0, y = 0
  const placed: { x: number; y: number; r: number }[] = []
  return layers.map((l, i) => {
    const b = layerBox(l), w = b.w * l.props.scale, h = b.h * l.props.scale, gap = h * 0.6
    let rotation = 0, z = 0, cx = 0, cy = 0
    if (layout === 'row') { cx = x + w / 2; x += w + gap }
    else if (layout === 'stairs') { cx = x + w / 2; cy = y + h / 2; x += w * 0.7; y += h * 1.3 }
    else if (layout === 'depth') { cx = (rand(i, 21) - 0.5) * w * 0.6; cy = (rand(i, 22) - 0.5) * h; z = i * FOCAL }
    else if (layout === 'tumble') {
      // Every other layer stands upright; each starts where the last one ended.
      const up = i % 2 === 1
      rotation = up ? (i % 4 === 1 ? -90 : 90) : 0
      const bw = up ? h : w, bh = up ? w : h
      cx = x + bw / 2
      cy = y + bh / 2
      if (up) { x += bw * 0.2; y += bh + gap } else x += bw + gap * 0.4
    } else {
      // Golden-angle spiral, pushed outwards until nothing overlaps.
      const a = i * 2.39996, own = Math.hypot(w, h) / 2
      let d = 0
      while (placed.some((q) => Math.hypot(q.x - Math.cos(a) * d, q.y - Math.sin(a) * d) < (q.r + own) * 0.82)) d += 20
      cx = Math.cos(a) * d
      cy = Math.sin(a) * d
      placed.push({ x: cx, y: cy, r: own })
      rotation = Math.round((rand(i, 23) - 0.5) * 50)
    }
    const a = (rotation * Math.PI) / 180, ox = (b.x + b.w / 2) * l.props.scale, oy = (b.y + b.h / 2) * l.props.scale
    const { x: _x, y: _y, z: _z, rotation: _r, ...tracks } = l.tracks
    return { ...l, tracks, props: { ...l.props, x: Math.round(cx - ox * Math.cos(a) + oy * Math.sin(a)), y: Math.round(cy - ox * Math.sin(a) - oy * Math.cos(a)), z, rotation } }
  })
}

/** Builds camera keyframes that visit the given layers in order of time; layers that start together go from the top of the timeline down. */
export function buildFlight(p: Project, ids: string[], o: Flight): Project {
  let stops = p.layers.filter((l) => ids.includes(l.id) && !l.pinned).reverse().sort((a, b) => a.start - b.start)
  if (!stops.length) return p
  // Layers that all begin together get an equal share of the time each.
  const n = stops.length, together = n > 1 && stops[n - 1].start - stops[0].start < 0.05
  if (o.asGiven && together) stops.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  const begin = o.from ?? stops[0].start, until = Math.max(begin + 0.2, Math.min(o.to ?? p.duration, p.duration)), span = until - begin, last0 = begin + span - (o.overview ? Math.min(span * 0.25, 2) : 0)
  const at = stops.map((l, i) => (together || o.from !== undefined && l.start < begin ? begin + (i / n) * (last0 - begin) : l.start))
  stops = arrange(stops, o.layout).map((l, i) => ({ ...l, start: together && !o.stay ? at[i] : l.start, end: o.stay ? until : together ? (at[i + 1] ?? until) : l.end }))
  const layers = p.layers.map((l) => stops.find((s) => s.id === l.id) ?? l)
  let camera: Camera = { ...p.camera, tracks: { ...p.camera.tracks } }
  for (const k of TARGET) {
    // The flight begins and ends with a cut. Outside of it the camera keeps its old way.
    const old = camera.tracks[k] ?? [], rest = p.camera.props[k], value = (t: number) => (old.length ? propAt(p.camera, k, t) : rest)
    camera.tracks[k] = [...(begin > 0.05 ? [...(old.length ? old.filter((q) => q.t < begin - 0.02) : [{ t: 0, v: rest, ease: 'hold' }]), { t: begin - 0.01, v: value(begin - 0.01), ease: 'hold' }] : []), ...(until < p.duration - 0.05 ? [{ t: until, v: value(until), ease: 'hold' }, ...old.filter((q) => q.t > until + 0.02)] : [])]
    if (!camera.tracks[k]!.length) delete camera.tracks[k]
  }
  const moves = stops.map((l, i) => ({ t: at[i], to: frameLayer(p, l, o.fill, Math.max(l.start, at[i])) }))
  if (o.overview) moves.push({ t: last0, to: frameAll(p, stops) })
  for (let i = 1; i < moves.length; i++) {
    // Shortest way round for the rotation.
    const prev = moves[i - 1].to.rotation, cur = moves[i].to
    cur.rotation = prev + ((((cur.rotation - prev) % 360) + 540) % 360) - 180
  }
  let last = moves[0].t
  camera = keyTarget(camera, last, moves[0].to, o.ease)
  for (let i = 1; i < moves.length; i++) {
    const free = moves[i].t - last, travel = Math.min(o.travel, Math.max(0.05, free * 0.95))
    // The trip straddles the start of the next layer, so the layer appears as the camera arrives.
    const leave = Math.max(last + 0.01, moves[i].t - travel * 0.35), arrive = Math.min(until < p.duration - 0.05 ? until - 0.02 : p.duration, leave + travel)
    camera = keyTarget(camera, leave, moves[i - 1].to, o.ease)
    camera = keyTarget(camera, arrive, moves[i].to, o.ease)
    last = arrive
  }
  if (until < p.duration - 0.05) camera = keyTarget(camera, until - 0.01, moves[moves.length - 1].to, 'hold')
  return { ...p, layers, camera }
}

export type CameraMove = 'push' | 'pull' | 'drift' | 'orbit' | 'beats' | 'hit'
const k = (t: number, v: number, ease = 'linear'): Keyframe => ({ t, v, ease })
/** Ready-made moves. "hit" shakes at `time`; "beats" punches in on every marker. */
export function cameraMove(p: Project, move: CameraMove, time: number, strength = 1): Camera {
  const c = p.camera, D = p.duration, base = viewAt({ props: { ...c.props }, tracks: {} }, 0), put = (cam: Camera, prop: CamProp, keys: Keyframe[]) => withKeys<CamProp, Camera>(cam, prop, keys, cam.props[prop])
  if (move === 'push') return put(c, 'zoom', [k(0, base.zoom), k(D, base.zoom * (1 + 0.18 * strength))])
  if (move === 'pull') return put(c, 'zoom', [k(0, base.zoom * (1 + 0.18 * strength)), k(D, base.zoom)])
  if (move === 'drift') return put(c, 'x', [k(0, base.x - p.width * 0.05 * strength), k(D, base.x + p.width * 0.05 * strength)])
  if (move === 'orbit') return put(c, 'rotation', [k(0, base.rotation - 4 * strength, 'easeInOut'), k(D, base.rotation + 4 * strength)])
  if (move === 'hit') {
    const keys = (c.tracks.shake ?? []).filter((q) => q.t < time - 0.03 || q.t > time + 0.6)
    return put(c, 'shake', [...keys, k(Math.max(0, time - 0.02), 0), k(time, 60 * strength, 'expoOut'), k(time + 0.55, 0)].sort((a, b) => a.t - b.t))
  }
  const marks = beatsOf(p).filter((m) => m < D)
  return put(c, 'zoom', marks.flatMap((m, i) => {
    const next = marks[i + 1] ?? D, back = Math.min(next - 0.03, m + 0.4)
    return back > m ? [k(m, base.zoom * (1 + 0.09 * strength), 'expoOut'), k(back, base.zoom, 'hold')] : []
  }))
}
