import { easing } from './easing'
import type { AnimProp, Keyframe, Layer } from './types'

export function evalTrack(keys: Keyframe[], t: number): number {
  if (t <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (t >= last.t) return last.v
  let i = 0
  while (keys[i + 1].t <= t) i++
  const a = keys[i], b = keys[i + 1]
  return a.v + (b.v - a.v) * easing(a.ease)((t - a.t) / (b.t - a.t))
}

/** `t` is relative to the start of the layer. */
export function propAt(layer: Layer, prop: AnimProp, t: number): number {
  const keys = layer.tracks[prop]
  return keys?.length ? evalTrack(keys, t) : layer.props[prop]
}

const EPS = 0.004

export function keyAt(layer: Layer, prop: AnimProp, t: number): Keyframe | undefined {
  return layer.tracks[prop]?.find((k) => Math.abs(k.t - t) < EPS)
}

export function setKey(keys: Keyframe[], t: number, v: number, ease = 'easeInOut'): Keyframe[] {
  const old = keys.find((k) => Math.abs(k.t - t) < EPS)
  return [...keys.filter((k) => k !== old), { t: old?.t ?? t, v, ease: old?.ease ?? ease }].sort((a, b) => a.t - b.t)
}

/** Writes a value the way an editor expects: an animated property gets a key at `t`, any other changes its base value. */
export function withProp<L extends Layer>(layer: L, prop: AnimProp, t: number, v: number): L {
  const keys = layer.tracks[prop]
  if (keys?.length) return { ...layer, tracks: { ...layer.tracks, [prop]: setKey(keys, t, v) } }
  return { ...layer, props: { ...layer.props, [prop]: v } }
}

export function toggleKey<L extends Layer>(layer: L, prop: AnimProp, t: number): L {
  const keys = layer.tracks[prop] ?? []
  const value = propAt(layer, prop, t)
  const hit = keyAt(layer, prop, t)
  const next = hit ? keys.filter((k) => k !== hit) : setKey(keys, t, value)
  const tracks = { ...layer.tracks }
  if (next.length) tracks[prop] = next
  else delete tracks[prop]
  return { ...layer, tracks, props: next.length ? layer.props : { ...layer.props, [prop]: value } }
}
