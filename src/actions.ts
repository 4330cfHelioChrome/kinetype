import { useSyncExternalStore } from 'react'
import { dbGet, dbPut } from './db'
import { detectBeats } from './engine/beats'
import { clearEffects, toggleEffect, type Effect } from './engine/effects'
import { sequence, styleOf } from './engine/layers'
import { makeAnim, makeLoop } from './engine/presets'
import { emptyProject, makeImage, makeShape, makeText, parseProject, uid } from './engine/project'
import { COUNTER } from './engine/text'
import { addPart, beatsOf, before, editPart, estimateTempo, hitsIn, makeTempo, nearest, next, partAt, tapTempo } from './engine/tempo'
import { codeOf, compile, ScriptError } from './engine/script'
import { changeKeys } from './engine/keyframes'
import { pathName } from './engine/paths'
import { refit, toDrawing } from './engine/pen'
import { groupOf, type Group, type Setting } from './find'
import { importClips, VIDEO } from './clips'
import { hasInk, isPicture } from './engine/clip'
import { didStep } from './steps'
import type { Layer, PathNode, ShapeKind, Unit } from './engine/types'
import { download, fileName } from './export/web'
import { desktop } from './desktop'
import { openFile, openFromDisk } from './files'
import { KOREAN_FONTS, LATIN_FONTS } from './fonts'
import { audioBuffer, audioMono, decodeImage, loadAssets, readDataUrl } from './media'
import { cleanLibrary, embedFonts, library, loadLibraryFonts, saveLibrary, type SavedFont } from './library'
import { isPlaying, now, pause, seek } from './player'
import { addLayers, animated, CAMERA, get, load, project, select, selectKeys, serialize, update, updateAnimated, updateLayers } from './store'

export type DialogName = 'export' | 'lyrics' | 'help' | 'library' | 'ai' | 'find' | null
let ui = { status: 'Click a preset to start, or pick a template', bad: false, dialog: null as DialogName, presetTab: 'in' as 'in' | 'loop' | 'out' | 'fx' | 'code', scene: false, left: 'presets' as 'presets' | 'workspace' | 'templates', right: 'props' as 'props' | 'code', panel: 'time' as 'lib' | 'props' | 'time' | '', multi: false, beat: 0, /** Which settings of a layer are shown. */ group: 'all' as Group, /** A setting to scroll to and mark. */ reveal: null as Setting | null, tool: '' as '' | 'pen' | 'draw' | 'letters' | 'points', /** Letters chosen with the letter tool. */ picked: [] as number[], /** Projects of the library to export, instead of the open one. */ batch: null as { name: string; from: string; projects: string[] } | null }
const subs = new Set<() => void>()
const set = (o: Partial<typeof ui>) => { ui = { ...ui, ...o }; subs.forEach((f) => f()) }
export const useUi = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => ui)
export const say = (status: string, bad = false) => set({ status, bad })
export const fail = (e: unknown) => say(e instanceof Error ? e.message : String(e), true)
export const openDialog = (dialog: DialogName) => { if (dialog) pause(); if (dialog === 'export') didStep('export'); set({ dialog, batch: null }) }
export const exportProjects = (batch: NonNullable<typeof ui.batch>) => set({ dialog: 'export', batch })
/** Shows the whole scene with the camera's frame in it, instead of what the camera sees. */
export const setScene = (scene: boolean) => set({ scene })
export const setPresetTab = (presetTab: typeof ui.presetTab) => set({ presetTab })
export const setLeft = (left: typeof ui.left) => set({ left })
/** Shows Properties or Code. On a small screen this also brings up the panel. */
export const openTab = (right: typeof ui.right) => set({ right, panel: 'props' })
/** Small screens show one panel at a time. Choosing the open one folds it away. */
export const setPanel = (panel: typeof ui.panel) => set({ panel: ui.panel === panel ? '' : panel })
/** Stands in for Shift on touch screens. */
export const setGroup = (group: Group) => set({ group })
/** Goes to a setting: selects something that has it, opens its section and marks the field. */
export function reveal(setting: Setting) {
  // A new object each time, so that the same setting can be asked for twice in a row.
  const s = { ...setting }
  const p = project(), t = now(), has = (l: Layer) => s.owner === 'layer' ? !(s.section === 'Fill and outline' && !hasInk(l)) && !(l.type === 'video' && l.soundOnly) : s.owner === 'picture' ? isPicture(l) : l.type === s.owner
  if (s.owner === 'project') select([])
  else if (s.owner === 'camera') select([CAMERA])
  else {
    const l = p.layers.find((x) => get().selected.includes(x.id) && has(x)) ?? p.layers.find((x) => has(x) && x.start <= t && x.end > t) ?? p.layers.find(has)
    if (!l) { say(`${s.label} belongs to ${s.owner === 'text' || s.owner === 'layer' ? 'a text. Press T to add one' : s.owner === 'shape' ? 'a shape. Add one with Shape above the preview' : s.owner === 'video' ? 'a video. Add one with Video above the preview' : 'an image or a video. Add one with the buttons above the preview'}, then search again.`, true); return }
    if (get().selected[0] !== l.id) select([l.id])
    if (t < l.start || t >= l.end) seek(l.start + Math.min(1.2, (l.end - l.start) / 2))
  }
  const g = groupOf(s.section)
  set({ status: `${s.label}: ${s.help}`, bad: false, right: 'props', panel: 'props', reveal: s, ...(ui.group !== 'all' && g && g !== ui.group ? { group: g } : {}) })
  // Only sections that are on the screen now may answer.
  setTimeout(() => { if (ui.reveal === s) set({ reveal: null }) }, 700)
}
export const setMulti = (multi: boolean) => set({ multi })
export const isMulti = () => ui.multi
export const setTool = (tool: typeof ui.tool) => { if (tool) pause(); set({ tool, picked: [] }) }
export const getTool = () => ui.tool
export const pickLetters = (picked: number[]) => set({ picked, tool: 'letters' })
/** Opens the letters of a text or the points of a shape for editing in the preview, or closes them. */
export function editParts() {
  if (ui.tool === 'letters' || ui.tool === 'points') { setTool(''); return }
  const l = project().layers.find((x) => x.id === get().selected[0])
  if (!l || !hasInk(l)) { say('Select a text or a shape first.', true); return }
  if (l.locked) { say('This layer is locked.', true); return }
  if (now() < l.start || now() >= l.end) seek(l.start + Math.min(1, (l.end - l.start) / 2))
  select([l.id])
  if (l.type === 'shape') updateLayers([l.id], (x) => (x.type === 'shape' ? toDrawing(x) : x))
  setTool(l.type === 'text' ? 'letters' : 'points')
}

/** New layers start at the playhead, or at 0 when the playhead is at the end. */
function span() {
  const p = project(), t = now() < p.duration - 0.2 ? now() : 0
  if (p.tempo?.snap) {
    const hits = hitsIn(p.tempo, p.duration), start = before(hits, t) ?? t, end = before(hits, Math.min(p.duration, start + 4))
    return { start, end: end !== null && end > start + 0.2 ? end : Math.max(start + 0.5, Math.min(p.duration, start + 4)) }
  }
  return { start: t, end: Math.max(t + 0.5, Math.min(p.duration, t + 4)) }
}
/** `at` is a place in the scene; without it the layer goes to the center. */
export function addText(at?: { x: number; y: number }) {
  const { height, width } = project()
  addLayers([makeText('Your text', { size: Math.round(Math.min(height, width) * 0.16), ...span(), props: at, in: makeAnim('rise') })])
  didStep('start')
  requestAnimationFrame(focusText)
}
export const focusText = () => { openTab('props'); requestAnimationFrame(() => {
  const el = document.getElementById('layer-text') as HTMLTextAreaElement | null; el?.focus()
  el?.select()
}) }
/** A number that counts from 0 to 100. The text around {n} stays. */
export function addCounter(place?: { x: number; y: number }) {
  const { height, width } = project(), at = span()
  addLayers([makeText('{n}', { name: 'Number', size: Math.round(Math.min(height, width) * 0.3), ...at, props: place, counter: { ...COUNTER, duration: Math.min(2, at.end - at.start) }, in: { ...makeAnim('fade'), unit: 'layer' } })])
  openTab('props')
  say('Write text around {n}, for example "${n}" or "{n}%". The numbers are under Counting number.')
}
export const addShape = (k: ShapeKind, at?: { x: number; y: number }) => addLayers([makeShape(k, { ...span(), props: at, in: makeAnim(k === 'line' ? 'wipe' : 'pop') })])

/** Adds a drawing. Its points are places in the scene. */
export function addDrawing(points: PathNode[], closed: boolean, done: boolean) {
  const p = project(), line = Math.max(2, Math.round(Math.min(p.width, p.height) * 0.012))
  const l = refit(makeShape('path', { name: 'Drawing', ...span(), w: 1, h: 1, nodes: points, closed, round: true, strokeWidth: closed ? 0 : line, ...(closed ? {} : { fill: null }) }))
  addLayers([l])
  if (done) setTool('')
  say(closed ? 'Drawing added. Edit points (E) changes it.' : 'Line added. Draw the line under Fill and outline makes it draw itself.')
}

/** A further motion on top of those the layer has. */
export function addMotion(phase: 'in' | 'loop' | 'out', id: string) {
  updateLayers(get().selected, (l) => (phase === 'loop' ? (l.loop ? { ...l, more: [...l.more, { phase, spec: makeLoop(id) }] } : { ...l, loop: makeLoop(id) }) : l[phase] ? { ...l, more: [...l.more, { phase, spec: makeAnim(id) }] } : { ...l, [phase]: makeAnim(id) }))
  const l = project().layers.find((x) => x.id === get().selected[0])
  if (l) { seek(phase === 'out' ? Math.max(l.start, l.end - 1.5) : l.start); say('Motion added on top. It is listed under More motions on the right.') }
}
export function applyPreset(phase: 'in' | 'loop' | 'out', id: string | null) {
  if (id) didStep('motion')
  if (!project().layers.some((l) => get().selected.includes(l.id))) { if (!id) return; addText() }
  const ids = get().selected
  updateLayers(ids, (l) => {
    if (phase === 'loop') return { ...l, loop: id ? { ...makeLoop(id), color: l.loop?.color ?? '#ffd23f' } : null }
    return { ...l, [phase]: id ? makeAnim(id) : null }
  })
  const l = project().layers.find((x) => x.id === ids[0])
  if (l && id) seek(phase === 'out' ? Math.max(l.start, l.end - 1.5) : l.start)
}

export function applyEffect(e: Effect) {
  if (!project().layers.some((l) => get().selected.includes(l.id))) addText()
  updateLayers(get().selected, (l) => toggleEffect(l, e))
  const l = project().layers.find((x) => x.id === get().selected[0])
  // Goes past the entrance, where there is little to see of an effect.
  if (l && !isPlaying() && (now() < l.start + 1.2 || now() >= l.end)) seek(Math.min(l.end - 0.05, l.start + 1.2))
}
export const noEffects = () => updateLayers(get().selected, clearEffects)

export const openPicker = (accept: string, multiple = false) => new Promise<File[]>((ok) => {
  const el = document.createElement('input')
  el.type = 'file'
  el.accept = accept
  el.multiple = multiple
  el.onchange = () => ok([...(el.files ?? [])])
  el.oncancel = () => ok([])
  el.click()
})
/** Gives the selected layers a motion written as code, or takes it away. */
export function applyCode(c: { name: string; unit: Unit; source: string; values?: Record<string, number> } | null) {
  if (!project().layers.some((l) => get().selected.includes(l.id))) { if (!c) return; addText(); updateLayers(get().selected, (l) => ({ ...l, in: null })) }
  updateLayers(get().selected, (l) => ({ ...l, code: c && { ...codeOf(c), unit: l.type === 'text' ? c.unit : 'layer' } }))
  const l = project().layers.find((x) => x.id === get().selected[0])
  if (l && c && (now() < l.start || now() >= l.end)) seek(l.start)
}
const kept = (ok: boolean, text: string) => (ok ? say(text) : say('This browser has no room to keep it. It stays until you close the page.', true))
/** Adds the code of the selected layer to the workspace. A code with the same name is replaced. */
export async function keepCode() {
  const c = project().layers.find((x) => x.id === get().selected[0])?.code
  if (!c || compile(c.source) instanceof ScriptError) { say('Select a layer with working code first.', true); return }
  const name = c.name.trim() || 'My motion', codes = library().codes, old = codes.find((x) => x.name === name), item = { id: old?.id ?? uid(), name, unit: c.unit, source: c.source, values: c.values }
  const ok = await saveLibrary({ codes: old ? codes.map((x) => (x === old ? item : x)) : [...codes, item] })
  set({ left: 'workspace' })
  kept(ok, old ? `${name} updated in the workspace.` : `${name} added to the workspace. Click it there to use it in any project.`)
}

const AUDIO = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i, FONT = /\.(ttf|otf|woff2?)$/i, IMAGE = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i

export async function importFiles(files: File[]) {
  for (const f of files) {
    try {
      if (/\.kinetype$/i.test(f.name)) await openFile(f)
      else if (/\.json$/i.test(f.name)) await openWorkspace(await f.text())
      else if (AUDIO.test(f.name) || f.type.startsWith('audio/')) await importAudio(f)
      else if (VIDEO.test(f.name) || f.type.startsWith('video/')) await importClips([f])
      else if (FONT.test(f.name)) await importFont(f)
      else if (IMAGE.test(f.name) || f.type.startsWith('image/')) await importImage(f)
      else say(`${f.name}: this file type is not supported.`, true)
    } catch (e) { fail(e) }
  }
}
export const pickImage = async () => importFiles(await openPicker('image/*', true))
export const pickAudio = async () => importFiles((await openPicker('audio/*,.mp3,.wav,.m4a,.ogg,.flac')).slice(0, 1))
export const pickFont = async () => importFiles(await openPicker('.ttf,.otf,.woff,.woff2', true))
export const pickProject = async () => { if (desktop) await openFromDisk(); else await importFiles((await openPicker('.kinetype')).slice(0, 1)) }
export const pickText = async (accept: string) => { const [f] = await openPicker(accept); return f ? f.text() : null }

async function importImage(f: File) {
  const data = await readDataUrl(f), img = await decodeImage(data), p = project(), id = uid()
  const w = img.naturalWidth || 400, h = img.naturalHeight || 400, k = Math.min(1, (p.width * 0.7) / w, (p.height * 0.7) / h)
  update((q) => ({ ...q, assets: { ...q.assets, [id]: { name: f.name, kind: 'image', data } } }))
  addLayers([makeImage(id, Math.round(w * k), Math.round(h * k), { name: f.name, ...span(), in: makeAnim('fade') })])
}
export async function importAudio(f: File) {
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
const register = (fonts: SavedFont[]) => loadAssets({ ...emptyProject(), assets: Object.fromEntries(fonts.map((f) => [f.id, { name: f.name, kind: 'font' as const, data: f.data }])) })
export const startLibrary = async () => register(await loadLibraryFonts())
/** `use` also gives the font to the selected texts. Returns its name. */
export async function importFont(f: File, use = true) {
  const data = await readDataUrl(f), base = f.name.replace(/\.[^.]+$/, '').replace(/["\\]/g, ''), fonts = library().fonts
  let font = fonts.find((x) => x.data === data), ok = true
  if (!font) {
    try { await new FontFace('test', `url(${data})`).load() } catch { throw new Error(`${f.name} is not a font that can be read.`) }
    const taken = new Set([...fonts.map((x) => x.name), ...Object.values(project().assets).map((x) => x.name), ...LATIN_FONTS, ...KOREAN_FONTS])
    let name = base
    for (let i = 2; taken.has(name); i++) name = `${base} ${i}`
    font = { id: uid(), name, data }
    await register([font])
    ok = await saveLibrary({ fonts: [...fonts, font] })
  }
  const { name } = font
  if (use) updateLayers(get().selected, (l) => (l.type === 'text' ? { ...l, font: name } : l))
  kept(ok, `Font ${name} added to the workspace. It is in the font list of every project.`)
  return name
}
/** Takes a font out of the workspace. A project that uses it keeps its own copy. */
export function removeFont(id: string) {
  if (embedFonts(project()) !== project()) update((p) => embedFonts(p))
  void saveLibrary({ fonts: library().fonts.filter((f) => f.id !== id) })
}
export function saveWorkspace() {
  download(new Blob([JSON.stringify({ kinetypeWorkspace: 1, ...library() })], { type: 'application/json' }), 'kinetype-workspace.json')
  say('Workspace saved. Open the file on another computer or in the desktop program.')
}
async function openWorkspace(text: string) {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { raw = null }
  if (!raw || typeof raw !== 'object' || !('kinetypeWorkspace' in raw)) throw new Error('This file is not a Kinetype workspace.')
  const add = cleanLibrary(raw), old = library(), merge = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]
  await register(add.fonts)
  const ok = await saveLibrary({ curves: [...new Set([...old.curves, ...add.curves])], styles: merge(old.styles, add.styles), codes: merge(old.codes, add.codes), fonts: merge(old.fonts, add.fonts) })
  set({ left: 'workspace' })
  kept(ok, 'Workspace opened. Its codes, styles, curves and fonts were added to yours.')
}
export const pickWorkspace = async () => importFiles((await openPicker('.json')).slice(0, 1))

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
/** Which part of the beat the properties show. */
export const setBeat = (beat: number) => set({ beat })
/** Shows the beat settings, and starts with 120 BPM in 4/4 when the project has no beat yet. */
export function openBeat(part?: number) {
  if (!project().tempo) { update((p) => ({ ...p, tempo: makeTempo() })); say('Set the BPM and the time signature. Layers, keyframes and the playhead now snap to the beat.') }
  select([])
  openTab('props')
  set({ beat: part ?? partAt(project().tempo!, now()) })
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('beat')?.scrollIntoView({ block: 'start' })))
}
export function changeBeatHere() {
  if (!project().tempo) { openBeat(); return }
  const { tempo, index } = addPart(project().tempo!, now())
  if (tempo === project().tempo) say('A part already starts here. Move the playhead to where the beat should change.', true)
  else { update((p) => ({ ...p, tempo })); say('A new part starts here. Its settings do not touch the bars before.') }
  openBeat(index)
}
export function beatFromMusic() {
  const a = project().audio, m = a && audioMono(a.asset), b = a && audioBuffer(a.asset)
  if (!a || !m || !b) { say('Add music first: Audio > Add music.', true); return }
  const hit = estimateTempo(detectBeats(m, b.sampleRate).map((t) => t - a.trim + a.start).filter((t) => t >= 0))
  if (!hit) { say('No steady beat found in this music. Type the BPM, or tap it.', true); return }
  update((p) => ({ ...p, tempo: p.tempo ? editPart(p.tempo, 0, hit) : makeTempo(hit) }))
  openBeat(0)
  say(`${hit.bpm} BPM. If the bars start on the wrong beat, change First beat. If it counts half or double, press ×2 or ÷2.`)
}
let taps: number[] = []
export function tapBeat(i: number) {
  const t = performance.now() / 1000
  taps = t - (taps.at(-1) ?? 0) > 2.5 ? [t] : [...taps.slice(-11), t]
  const bpm = tapTempo(taps)
  if (bpm) update((p) => ({ ...p, tempo: p.tempo && editPart(p.tempo, i, { bpm }) }), 'tap')
  say(bpm ? `${bpm} BPM from ${taps.length} taps. Keep tapping for a better result.` : 'Keep tapping in time.')
}
export function toggleBeatSnap() {
  const { tempo } = project()
  if (!tempo) { openBeat(); return }
  update((p) => ({ ...p, tempo: { ...tempo, snap: !tempo.snap } }))
  say(tempo.snap ? 'Snapping to the beat is off.' : 'Snapping to the beat is on. Hold Alt to move freely.')
}
export function seekBeat(dir: 1 | -1) {
  const list = beatsOf(project()), t = now(), to = dir > 0 ? next(list, t + 0.001) : before(list, t - 0.002)
  if (!list.length) say('Set the beat first: Audio > Set the beat.', true)
  else if (to !== null) seek(to, true)
}
/** Moves the selected keyframes, or else the edges of the selected layers, to the nearest beats. */
export function snapToBeat() {
  const { selected, key, keys, project: p } = get(), list = beatsOf(p)
  if (!list.length) { say('Set the beat first: Audio > Set the beat.', true); return }
  if (key) {
    const l = p.layers.find((x) => x.id === key.layer), start = l?.start ?? 0, length = l ? l.end - l.start : p.duration, at = (t: number) => nearest(list, start + t)! - start
    const done = changeKeys(animated(key.layer)!, keys, length, (k) => ({ ...k, t: at(k.t) }))
    if (!done) { say('Two of these keyframes would land on the same beat, or outside the layer. Choose finer steps.', true); return }
    updateAnimated(key.layer, () => done)
    selectKeys(key.layer, keys.map((r) => ({ ...r, t: at(r.t) })))
    say(`${keys.length} keyframe${keys.length > 1 ? 's' : ''} moved to the beat.`)
    return
  }
  const n = p.layers.filter((l) => selected.includes(l.id) && !l.locked).length
  if (!n) { say('Select layers or keyframes first.', true); return }
  updateLayers(selected, (l) => { const start = nearest(list, l.start)!, end = nearest(list, l.end)!; return { ...l, start, end: end > start + 0.04 ? end : next(list, start) ?? start + l.end - l.start } })
  say(`${n} layer${n > 1 ? 's' : ''} moved to the beat.`)
}
/** Starts each selected layer on its own beat or marker, in order. */
export function cutToMarkers() {
  const { selected, project: p } = get(), marks = beatsOf(p)
  const layers = p.layers.filter((l) => selected.includes(l.id)).sort((a, b) => a.start - b.start)
  if (!marks.length || layers.length < 2) { say('Select two or more layers and set a beat or markers first.', true); return }
  const from = marks.findIndex((m) => m >= layers[0].start - 0.05), use = marks.slice(Math.max(0, from))
  const at = new Map<string, Partial<Layer>>()
  layers.forEach((l, i) => { if (use[i] !== undefined) at.set(l.id, { start: use[i], end: use[i + 1] ?? Math.max(use[i] + 0.5, p.duration) }) })
  update((q) => ({ ...q, layers: q.layers.map((l) => (at.has(l.id) ? ({ ...l, ...at.get(l.id) } as Layer) : l)) }))
  say(`${at.size} layers placed on beats.`)
}

const PROP_NAMES: Record<string, string> = {
  x: 'X', y: 'Y', z: 'Depth', scale: 'Scale', rotation: 'Rotation', skew: 'Slant', sx: 'Stretch X', sy: 'Stretch Y', opacity: 'Opacity', blur: 'Blur', tracking: 'Letter spacing', bend: 'Bend', along: 'Along the curve', mix: 'Color blend', fx: 'Effect strength', trimStart: 'Line start', trimEnd: 'Line end', trimShift: 'Line shift', zoom: 'Zoom', shake: 'Shake', dof: 'Depth blur', focus: 'Focus depth',
}
export const propName = (prop: string) => PROP_NAMES[prop] ?? pathName(prop) ?? prop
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
  set({ left: 'workspace' })
  say(`Style of ${l.name} added to the workspace. It is there in every project.`)
}
