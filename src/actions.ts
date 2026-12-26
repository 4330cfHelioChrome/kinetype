import { useSyncExternalStore } from 'react'
import { detectBeats } from './engine/beats'
import { sequence, styleOf } from './engine/layers'
import { makeAnim, makeLoop } from './engine/presets'
import { emptyProject, makeImage, makeShape, makeText, parseProject, uid } from './engine/project'
import type { Layer, ShapeKind } from './engine/types'
import { download, fileName } from './export/web'
import { audioBuffer, audioMono, decodeImage, loadAssets, readDataUrl } from './media'
import { library, saveLibrary } from './library'
import { now, pause, seek } from './player'
import { addLayers, animated, CAMERA, get, load, project, select, serialize, update, updateLayers } from './store'

export type DialogName = 'export' | 'lyrics' | 'help' | null
let ui = { status: 'Click a preset to start, or pick a template', bad: false, dialog: null as DialogName, presetTab: 'in' as 'in' | 'loop' | 'out' | 'mine', scene: false }
const subs = new Set<() => void>()
const set = (o: Partial<typeof ui>) => { ui = { ...ui, ...o }; subs.forEach((f) => f()) }
export const useUi = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => ui)
export const say = (status: string, bad = false) => set({ status, bad })
export const fail = (e: unknown) => say(e instanceof Error ? e.message : String(e), true)
export const openDialog = (dialog: DialogName) => { if (dialog) pause(); set({ dialog }) }
/** Shows the whole scene with the camera's frame in it, instead of what the camera sees. */
export const setScene = (scene: boolean) => set({ scene })
export const setPresetTab = (presetTab: typeof ui.presetTab) => set({ presetTab })

/** New layers start at the playhead, or at 0 when the playhead is at the end. */
function span() {
  const p = project(), t = now() < p.duration - 0.2 ? now() : 0
  return { start: t, end: Math.max(t + 0.5, Math.min(p.duration, t + 4)) }
}
export function addText() {
  const { height, width } = project()
  addLayers([makeText('Your text', { size: Math.round(Math.min(height, width) * 0.16), ...span(), in: makeAnim('rise') })])
  requestAnimationFrame(focusText)
}
export const focusText = () => { const el = document.getElementById('layer-text') as HTMLTextAreaElement | null; el?.focus(); el?.select() }
export const addShape = (k: ShapeKind) => addLayers([makeShape(k, { ...span(), in: makeAnim(k === 'line' ? 'wipe' : 'pop') })])

export function applyPreset(phase: 'in' | 'loop' | 'out', id: string | null) {
  if (!project().layers.some((l) => get().selected.includes(l.id))) { if (!id) return; addText() }
  const ids = get().selected
  updateLayers(ids, (l) => {
    if (phase === 'loop') return { ...l, loop: id ? { ...makeLoop(id), color: l.loop?.color ?? '#ffd23f' } : null }
    return { ...l, [phase]: id ? makeAnim(id) : null }
  })
  const l = project().layers.find((x) => x.id === ids[0])
  if (l && id) seek(phase === 'out' ? Math.max(l.start, l.end - 1.5) : l.start)
}

const openPicker = (accept: string, multiple = false) => new Promise<File[]>((ok) => {
  const el = document.createElement('input')
  el.type = 'file'
  el.accept = accept
  el.multiple = multiple
  el.onchange = () => ok([...(el.files ?? [])])
  el.oncancel = () => ok([])
  el.click()
})
const AUDIO = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i, FONT = /\.(ttf|otf|woff2?)$/i, IMAGE = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i

export async function importFiles(files: File[]) {
  for (const f of files) {
    try {
      if (/\.kinetype$/i.test(f.name)) openText(await f.text())
      else if (AUDIO.test(f.name) || f.type.startsWith('audio/')) await importAudio(f)
      else if (FONT.test(f.name)) await importFont(f)
      else if (IMAGE.test(f.name) || f.type.startsWith('image/')) await importImage(f)
      else say(`${f.name}: this file type is not supported.`, true)
    } catch (e) { fail(e) }
  }
}
export const pickImage = async () => importFiles(await openPicker('image/*', true))
export const pickAudio = async () => importFiles((await openPicker('audio/*,.mp3,.wav,.m4a,.ogg,.flac')).slice(0, 1))
export const pickFont = async () => importFiles(await openPicker('.ttf,.otf,.woff,.woff2', true))
export const pickProject = async () => importFiles((await openPicker('.kinetype')).slice(0, 1))
export const pickText = async (accept: string) => { const [f] = await openPicker(accept); return f ? f.text() : null }

async function importImage(f: File) {
  const data = await readDataUrl(f), img = await decodeImage(data), p = project(), id = uid()
  const w = img.naturalWidth || 400, h = img.naturalHeight || 400, k = Math.min(1, (p.width * 0.7) / w, (p.height * 0.7) / h)
  update((q) => ({ ...q, assets: { ...q.assets, [id]: { name: f.name, kind: 'image', data } } }))
  addLayers([makeImage(id, Math.round(w * k), Math.round(h * k), { name: f.name, ...span(), in: makeAnim('fade') })])
}
async function importAudio(f: File) {
  say(`Reading ${f.name}...`)
  const id = uid(), data = await readDataUrl(f), asset = { name: f.name, kind: 'audio' as const, data }
  await loadAssets({ ...emptyProject(), assets: { [id]: asset } })
  const buf = audioBuffer(id)
  if (!buf) throw new Error('This audio file cannot be read. Try MP3, WAV, M4A or OGG.')
  update((p) => ({
    ...p, assets: { ...p.assets, [id]: asset }, audio: { asset: id, start: 0, trim: 0, volume: 1, fadeOut: 0 },
    duration: p.audio ? p.duration : Math.max(p.duration, Math.round(buf.duration * 100) / 100),
  }))
  say(`${f.name} added. Audio > Detect beats puts a marker on every beat.`)
}
async function importFont(f: File) {
  const family = f.name.replace(/\.[^.]+$/, ''), data = await readDataUrl(f), id = uid()
  try { await new FontFace(family, `url(${data})`).load() } catch { throw new Error(`${f.name} is not a font that can be read.`) }
  const asset = { name: family, kind: 'font' as const, data }
  await loadAssets({ ...emptyProject(), assets: { [id]: asset } })
  update((p) => ({ ...p, assets: { ...p.assets, [id]: asset }, layers: p.layers.map((l) => (get().selected.includes(l.id) && l.type === 'text' ? { ...l, font: family } : l)) }))
  say(`Font ${family} added to the project.`)
}

export function beats() {
  const a = project().audio, m = a && audioMono(a.asset), b = a && audioBuffer(a.asset)
  if (!a || !m || !b) { say('Add music first: Audio > Add music.', true); return }
  const found = detectBeats(m, b.sampleRate).map((t) => t - a.trim + a.start).filter((t) => t >= 0 && t <= project().duration)
  update((p) => ({ ...p, markers: found }))
  say(found.length ? `${found.length} beats marked. Layers and keyframes snap to them.` : 'No clear beats found. Press M while playing to set markers by hand.', !found.length)
}
export const addMarker = () => {
  const t = now()
  update((p) => ({ ...p, markers: p.markers.some((m) => Math.abs(m - t) < 0.02) ? p.markers.filter((m) => Math.abs(m - t) >= 0.02) : [...p.markers, t].sort((a, b) => a - b) }))
}
/** Starts each selected layer on its own marker, in order. */
export function cutToMarkers() {
  const { selected, project: p } = get(), marks = p.markers
  const layers = p.layers.filter((l) => selected.includes(l.id)).sort((a, b) => a.start - b.start)
  if (!marks.length || layers.length < 2) { say('Select two or more layers and set some markers first.', true); return }
  const from = marks.findIndex((m) => m >= layers[0].start - 0.05), use = marks.slice(Math.max(0, from))
  const at = new Map<string, Partial<Layer>>()
  layers.forEach((l, i) => { if (use[i] !== undefined) at.set(l.id, { start: use[i], end: use[i + 1] ?? Math.max(use[i] + 0.5, p.duration) }) })
  update((q) => ({ ...q, layers: q.layers.map((l) => (at.has(l.id) ? ({ ...l, ...at.get(l.id) } as Layer) : l)) }))
  say(`${at.size} layers placed on markers.`)
}

export const PROP_NAMES: Record<string, string> = {
  x: 'X', y: 'Y', z: 'Depth', scale: 'Scale', rotation: 'Rotation', skew: 'Slant', opacity: 'Opacity', blur: 'Blur', tracking: 'Letter spacing', bend: 'Bend', along: 'Along the curve', zoom: 'Zoom', shake: 'Shake', dof: 'Depth blur', focus: 'Focus depth',
}
/** Jumps to the previous or next keyframe or edge of the selection. */
export function seekKey(dir: 1 | -1) {
  const { selected, project: p, key } = get(), t = now(), at: number[] = []
  const sel = selected.length ? selected : [CAMERA, ...p.layers.map((l) => l.id)]
  for (const id of sel) {
    const l = p.layers.find((x) => x.id === id), from = l?.start ?? 0
    if (l) at.push(l.start, l.end)
    for (const keys of Object.values(animated(id)?.tracks ?? {})) for (const k of keys ?? []) at.push(from + k.t)
  }
  const near = at.filter((x) => (dir > 0 ? x > t + 0.004 : x < t - 0.004)), to = dir > 0 ? Math.min(...near) : Math.max(...near)
  if (!Number.isFinite(to)) return
  seek(to)
  if (!key) return
  const start = p.layers.find((l) => l.id === key.layer)?.start ?? 0, k = animated(key.layer)?.tracks[key.prop]?.find((q) => Math.abs(start + q.t - to) < 0.02)
  if (k) select(selected, { ...key, t: k.t })
}

export function sequenceSelected(gap: number | null) {
  const ls = project().layers.filter((l) => get().selected.includes(l.id) && !l.locked)
  if (ls.length < 2) { say('Select two or more layers first.', true); return }
  const at = sequence(ls, gap), end = Math.max(...[...at.values()].map((v) => v.end))
  update((p) => ({ ...p, duration: Math.max(p.duration, end), layers: p.layers.map((l) => (at.has(l.id) ? { ...l, ...at.get(l.id) } : l)) }))
}

export function saveStyle() {
  const l = project().layers.find((x) => x.id === get().selected[0])
  if (!l) { say('Select the layer whose style you want to keep.', true); return }
  saveLibrary({ styles: [...library().styles, { id: uid(), name: l.name, type: l.type, style: styleOf(l) }] })
  set({ presetTab: 'mine' })
  say(`Style of ${l.name} saved under Presets > Mine. It is there in every project.`)
}

function openText(text: string) {
  const p = parseProject(text)
  pause()
  load(p)
  seek(0)
  say(`${p.name} opened.`)
}
export const openNamed = (_name: string, text: string) => { try { openText(text) } catch (e) { fail(e) } }
export function save() {
  download(new Blob([serialize()], { type: 'application/json' }), `${fileName(project().name)}.kinetype`)
  say('Project saved. The file contains its images, music and fonts.')
}

// The last project is kept in the browser, so a reload loses nothing.
const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('kinetype', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db()
  try { return await new Promise<T>((ok, no) => { const r = fn(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) } finally { d.close() }
}
export const autosave = () => tx('readwrite', (s) => s.put(serialize(), 'last'))
export async function restore(): Promise<boolean> {
  try {
    const text = await tx<string | undefined>('readonly', (s) => s.get('last'))
    if (!text) return false
    const p = parseProject(text)
    if (!p.layers.length && !p.audio) return false
    load(p)
    return true
  } catch { return false }
}
