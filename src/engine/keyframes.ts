import { easing, mirrorEase } from './easing'
import type { Keyframe } from './types'

/** Anything with keyframes: a layer or the camera. */
export interface Animated<P extends string> { props: Record<P, number>; tracks: Partial<Record<P, Keyframe[]>> }

export function evalTrack(keys: Keyframe[], t: number): number {
  if (t <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (t >= last.t) return last.v
  let i = 0
  while (keys[i + 1].t <= t) i++
  const a = keys[i], b = keys[i + 1]
  return a.v + (b.v - a.v) * easing(a.ease)((t - a.t) / (b.t - a.t))
}

/** For a layer, `t` is relative to its start. For the camera it is the project time. */
export function propAt<P extends string>(o: Animated<P>, prop: P, t: number): number {
  const keys = o.tracks[prop]
  return keys?.length ? evalTrack(keys, t) : o.props[prop]
}

const EPS = 0.004
export function keyAt<P extends string>(o: Animated<P>, prop: P, t: number): Keyframe | undefined {
  return o.tracks[prop]?.find((k) => Math.abs(k.t - t) < EPS)
}

export function setKey(keys: Keyframe[], t: number, v: number, ease = 'easeInOut'): Keyframe[] {
  const old = keys.find((k) => Math.abs(k.t - t) < EPS)
  return [...keys.filter((k) => k !== old), { t: old?.t ?? t, v, ease: old?.ease ?? ease }].sort((a, b) => a.t - b.t)
}

/** Writes a value the way an editor expects: an animated property gets a key at `t`, any other changes its base value. */
export function withProp<P extends string, O extends Animated<P>>(o: O & Animated<P>, prop: P, t: number, v: number): O {
  const keys = o.tracks[prop]
  if (keys?.length) return { ...o, tracks: { ...o.tracks, [prop]: setKey(keys, t, v) } }
  return { ...o, props: { ...o.props, [prop]: v } }
}

/** Replaces the keys of a property. An empty list ends the animation and leaves the property at `rest`. */
export function withKeys<P extends string, O extends Animated<P>>(o: O & Animated<P>, prop: P, keys: Keyframe[], rest: number): O {
  const tracks = { ...o.tracks }
  if (keys.length) tracks[prop] = keys
  else delete tracks[prop]
  return { ...o, tracks, props: keys.length ? o.props : { ...o.props, [prop]: rest } }
}

export function toggleKey<P extends string, O extends Animated<P>>(o: O & Animated<P>, prop: P, t: number): O {
  const keys = o.tracks[prop] ?? [], value = propAt(o, prop, t), hit = keyAt(o, prop, t)
  return withKeys<P, O>(o, prop, hit ? keys.filter((k) => k !== hit) : setKey(keys, t, value), value)
}

/** Names one keyframe of a layer or the camera. */
export interface KeyRef { prop: string; t: number }
type Any = Animated<string>
/** Changes the named keyframes. Returns null when one would leave 0..length or land on another. */
export function changeKeys<O extends Any>(o: O, refs: KeyRef[], length: number, fn: (k: Keyframe) => Keyframe): O | null {
  const tracks = { ...o.tracks }
  for (const prop of new Set(refs.map((r) => r.prop))) {
    const at = new Set(refs.filter((r) => r.prop === prop).map((r) => r.t)), keys = (o.tracks[prop] ?? []).map((k) => (at.has(k.t) ? fn(k) : k)).sort((a, b) => a.t - b.t)
    if (keys.some((k, i) => k.t < -1e-6 || k.t > length + 0.001 || (i > 0 && k.t - keys[i - 1].t < EPS))) return null
    if (keys.length) tracks[prop] = keys
  }
  return { ...o, tracks }
}
const ends = (refs: KeyRef[]) => { const t = refs.map((r) => r.t); return [Math.min(...t), Math.max(...t)] }
/** Time of a keyframe after the named ones were stretched to `span` seconds, from the first on. */
export const stretched = (refs: KeyRef[], span: number) => { const [a, b] = ends(refs); return (t: number) => (b > a ? a + ((t - a) * span) / (b - a) : t) }
export const spanOf = (refs: KeyRef[]) => { const [a, b] = ends(refs); return b - a }
/** Plays the named keyframes backwards in the same time. */
export function reverseKeys<O extends Any>(o: O, refs: KeyRef[]): { next: O; refs: KeyRef[] } {
  const [a, b] = ends(refs), turn = (t: number) => a + b - t, tracks = { ...o.tracks }
  for (const prop of new Set(refs.map((r) => r.prop))) {
    const at = new Set(refs.filter((r) => r.prop === prop).map((r) => r.t)), own = (o.tracks[prop] ?? []).filter((k) => at.has(k.t))
    // An easing belongs to the way to the next keyframe, so it moves to the other end of that way.
    const back = own.map((k, i) => ({ ...k, t: turn(k.t), ease: i ? mirrorEase(own[i - 1].ease) : own[own.length - 1].ease }))
    const rest = (o.tracks[prop] ?? []).filter((k) => !at.has(k.t) && !back.some((q) => Math.abs(q.t - k.t) < EPS))
    tracks[prop] = [...rest, ...back].sort((x, y) => x.t - y.t)
  }
  return { next: { ...o, tracks }, refs: refs.map((r) => ({ prop: r.prop, t: turn(r.t) })) }
}
export function dropKeys<O extends Any>(o: O, refs: KeyRef[]): O {
  let out = o
  for (const prop of new Set(refs.map((r) => r.prop))) {
    const keys = o.tracks[prop] ?? [], gone = keys.filter((k) => refs.some((r) => r.prop === prop && r.t === k.t))
    if (gone.length) out = withKeys<string, O>(out, prop, keys.filter((k) => !gone.includes(k)), gone[0].v)
  }
  return out
}
