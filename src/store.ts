import { useSyncExternalStore } from 'react'
import { emptyProject, pruneAssets, uid } from './engine/project'
import type { AnimProp, Layer, Project } from './engine/types'

export interface State {
  project: Project
  selected: string[]
  /** Selected keyframe, for editing its curve. */
  key: { layer: string; prop: AnimProp; t: number } | null
  past: Project[]
  future: Project[]
}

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
const keepSel = (p: Project) => state.selected.filter((id) => p.layers.some((l) => l.id === id))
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

export function addLayers(layers: Layer[]) {
  update((p) => ({ ...p, layers: [...p.layers, ...layers], duration: Math.max(p.duration, ...layers.map((l) => l.end)) }))
  select(layers.map((l) => l.id))
}
export function removeSelected() {
  const { selected, key } = state
  if (key) {
    updateLayers([key.layer], (l) => {
      const keys = (l.tracks[key.prop] ?? []).filter((k) => k.t !== key.t), tracks = { ...l.tracks }
      const gone = l.tracks[key.prop]?.find((k) => k.t === key.t)
      if (keys.length) tracks[key.prop] = keys
      else delete tracks[key.prop]
      return { ...l, tracks, props: keys.length || !gone ? l.props : { ...l.props, [key.prop]: gone.v } }
    })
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
export const copy = () => { clip = state.project.layers.filter((l) => state.selected.includes(l.id)) }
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
      return [{ ...l, end: t, out: null }, { ...structuredClone(l), id: uid(), start: t, in: null, tracks }]
    }),
  }))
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

export const serialize = () => JSON.stringify(pruneAssets(state.project))
