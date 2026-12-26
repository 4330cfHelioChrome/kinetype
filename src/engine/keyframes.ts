import { easing } from './easing'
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
