import { embedFonts } from './library'
import { useSyncExternalStore } from 'react'
import { splitText, styleOf, withStyle, type Style } from './engine/layers'
import { setKey, withKeys, type Animated } from './engine/keyframes'
import { emptyProject, pruneAssets, uid } from './engine/project'
import type { Keyframe, Layer, Project, TextLayer } from './engine/types'

export interface State {
  project: Project
  selected: string[]
  /** Selected keyframe, for editing its curve. `layer` is a layer id or CAMERA. */
  key: { layer: string; prop: string; t: number } | null
  past: Project[]
  future: Project[]
}

/** Stands for the camera wherever a layer id is expected. */
export const CAMERA = 'camera'

let state: State = { project: emptyProject(), selected: [], key: null, past: [], future: [] }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export const get = () => state
export const project = () => state.project
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const useStore = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state))

let lastTag = '', lastAt = 0
/** Changes the project. Edits with the same tag in quick succession (a drag, typing) become one undo step. */
export function update(fn: (p: Project) => Project, tag = '') {
  const next = fn(state.project)
  if (next === state.project) return
  const merge = tag !== '' && tag === lastTag && Date.now() - lastAt < 900
  lastTag = tag
  lastAt = Date.now()
  state = { ...state, project: next, past: merge ? state.past : [...state.past.slice(-99), state.project], future: [] }
  emit()
}
export const endGesture = () => { lastTag = '' }

export function load(p: Project) {
  lastTag = ''
  state = { project: p, selected: [], key: null, past: [], future: [] }
  emit()
}
const keepSel = (p: Project) => state.selected.filter((id) => id === CAMERA || p.layers.some((l) => l.id === id))
export function undo() {
  const prev = state.past.at(-1)
  if (!prev) return
  lastTag = ''
  state = { project: prev, selected: keepSel(prev), key: null, past: state.past.slice(0, -1), future: [state.project, ...state.future] }
  emit()
}
export function redo() {
  const [next, ...rest] = state.future
  if (!next) return
  lastTag = ''
  state = { project: next, selected: keepSel(next), key: null, past: [...state.past, state.project], future: rest }
  emit()
}
export function select(ids: string[], key: State['key'] = null) { state = { ...state, selected: ids, key }; emit() }

export const updateLayers = (ids: string[], fn: (l: Layer) => Layer, tag = '') =>
  update((p) => ({ ...p, layers: p.layers.map((l) => (ids.includes(l.id) && !l.locked ? fn(l) : l)) }), tag)

/** Changes a layer or the camera through what they share: properties with keyframes. */
export function updateAnimated(id: string, fn: (o: Animated<string>) => Animated<string>, tag = '') {
  if (id === CAMERA) update((p) => ({ ...p, camera: fn(p.camera as Animated<string>) as Project['camera'] }), tag)
  else updateLayers([id], (l) => fn(l as unknown as Animated<string>) as unknown as Layer, tag)
}
export const animated = (id: string): Animated<string> | undefined =>
  (id === CAMERA ? state.project.camera : state.project.layers.find((l) => l.id === id)) as Animated<string> | undefined
export const keysOf = (id: string, prop: string): Keyframe[] => animated(id)?.tracks[prop] ?? []

export function addLayers(layers: Layer[]) {
  update((p) => ({ ...p, layers: [...p.layers, ...layers], duration: Math.max(p.duration, ...layers.map((l) => l.end)) }))
  select(layers.map((l) => l.id))
}
export function removeSelected() {
  const { selected, key } = state
  if (key) {
    const keys = keysOf(key.layer, key.prop), gone = keys.find((k) => k.t === key.t)
    updateAnimated(key.layer, (o) => withKeys<string, Animated<string>>(o, key.prop, keys.filter((k) => k !== gone), gone?.v ?? o.props[key.prop]))
    select(selected)
    return
  }
  if (!selected.length) return
  update((p) => ({ ...p, layers: p.layers.filter((l) => !selected.includes(l.id) || l.locked) }))
  select([])
}
const clone = (l: Layer, rows: Map<string, string>): Layer => {
  const id = uid()
  if (!rows.has(l.row)) rows.set(l.row, id)
  return { ...structuredClone(l), id, row: rows.get(l.row)! }
}
let clip: Layer[] = []
let keyClip: { prop: string; v: number; ease: string } | null = null
export const copy = () => {
  const { key } = state, k = key && keysOf(key.layer, key.prop).find((q) => q.t === key.t)
  if (key && k) { keyClip = { prop: key.prop, v: k.v, ease: k.ease }; clip = []; return }
  keyClip = null
  clip = state.project.layers.filter((l) => state.selected.includes(l.id))
}
/** Puts the copied keyframe on the selected layer or the camera at project time `t`. */
export function pasteKey(t: number): boolean {
  const id = state.selected[0], o = id ? animated(id) : undefined, c = keyClip
  if (!c || !o || !(c.prop in o.props)) return false
  const at = t - (state.project.layers.find((l) => l.id === id)?.start ?? 0)
  if (at < 0) return false
  updateAnimated(id, (x) => ({ ...x, tracks: { ...x.tracks, [c.prop]: setKey((x.tracks[c.prop] ?? []).filter((k) => Math.abs(k.t - at) > 0.004), at, c.v, c.ease) } }))
  return true
}
export const paste = (from = clip) => {
  if (!from.length) return
  const rows = new Map<string, string>()
  addLayers(from.map((l) => ({ ...clone(l, rows), props: { ...l.props, x: l.props.x + 30, y: l.props.y + 30 } })))
}
export const duplicate = () => paste(state.project.layers.filter((l) => state.selected.includes(l.id)))

/** Cuts the selected layers in two at time `t`. The first half keeps the entrance, the second the exit. */
export function splitAt(t: number) {
  const hit = state.project.layers.filter((l) => state.selected.includes(l.id) && !l.locked && t > l.start + 0.02 && t < l.end - 0.02)
  if (!hit.length) return
  update((p) => ({
    ...p,
    layers: p.layers.flatMap((l) => {
      if (!hit.includes(l)) return [l]
      const off = t - l.start
      const tracks = Object.fromEntries(Object.entries(l.tracks).map(([k, keys]) => [k, keys.map((q) => ({ ...q, t: q.t - off }))]))
      return [{ ...l, end: t, out: null }, { ...structuredClone(l), id: uid(), start: t, in: null, tracks, code: l.code && { ...l.code, offset: l.code.offset + off } }]
    }),
  }))
}
let style: Style | null = null
export function copyStyle() { const l = state.project.layers.find((x) => x.id === state.selected[0]); if (l) style = styleOf(l); return !!l }
export function pasteStyle(from = style) { if (from) updateLayers(state.selected, (l) => withStyle(l, from)); return !!from }

/** Replaces the selected text layers by one layer per word, line or letter. */
export function splitSelected(unit: 'char' | 'word' | 'line') {
  const hit = state.project.layers.filter((l): l is TextLayer => l.type === 'text' && !l.locked && state.selected.includes(l.id))
  if (!hit.length) return 0
  const parts = new Map(hit.map((l) => [l.id, splitText(l, unit)]))
  update((p) => ({ ...p, layers: p.layers.flatMap((l): Layer[] => parts.get(l.id)?.slice().reverse() ?? [l]) }))
  const ids = [...parts.values()].flat().map((l) => l.id)
  select(ids)
  return ids.length
}

/** Moves the rows of the selection up (towards the viewer) or down. */
export function reorder(dir: 1 | -1) {
  update((p) => {
    const rows = rowsOf(p), sel = new Set(p.layers.filter((l) => state.selected.includes(l.id)).map((l) => l.row))
    const order = dir > 0 ? rows.slice().reverse() : rows
    const out = order.slice()
    for (let i = 1; i < out.length; i++) if (sel.has(out[i]) && !sel.has(out[i - 1])) [out[i - 1], out[i]] = [out[i], out[i - 1]]
    const final = dir > 0 ? out.reverse() : out
    if (final.every((r, i) => r === rows[i])) return p
    return { ...p, layers: final.flatMap((r) => p.layers.filter((l) => l.row === r)) }
  })
}
/** Row ids from back to front. */
export const rowsOf = (p: Project) => [...new Set(p.layers.map((l) => l.row))]

export const serialize = () => JSON.stringify(pruneAssets(embedFonts(state.project)))
