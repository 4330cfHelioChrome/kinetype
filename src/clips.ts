import { say, fail, openPicker } from './actions'
import { desktop } from './desktop'
import { changeAndFollow, cutLeft, cutRight, fitCanvas, freezeAt, isPicture, isSound, removeAndClose, sizeFor, transition, TRANSITIONS, withSpeed } from './engine/clip'
import { makeVideo, uid } from './engine/project'
import type { Asset, Layer, VideoLayer } from './engine/types'
import { loadAssets } from './media'
import { now, seek } from './player'
import { get, project, select, splitAt, update } from './store'
import { dropVideo, isLoose, keepVideo, probe, sizeOf, takeFile } from './video'

// The commands for cutting. What they do to a project is in engine/clip.ts.

export const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|mpe?g|ogv|3gp|ts|mts|m2ts|flv)$/i
export const pickVideo = async () => importClips(await openPicker('video/*,.mkv,.mov,.avi,.mts', true))
export const pickSound = async () => importClips(await openPicker('audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac', true), true)
export async function importClips(files: File[], sound = false) { for (const f of files) try { await importClip(f, sound) } catch (e) { fail(e) } }

/** Keeps a file and finds out what is in it. `given` is the key of one that the shell has already. */
export async function readClip(name: string, f: File | null, given?: string): Promise<Asset & { fps?: number }> {
  let key = given ?? (await keepVideo(f!))
  await takeFile(key)
  let info = await probe(key)
  if (!info && desktop) {
    say(`Converting ${name}. A long video takes some minutes.`)
    key = await desktop.videoConvert(key)
    await takeFile(key)
    info = await probe(key)
  }
  if (!info) { await dropVideo(key); throw new Error(`${name}: this ${desktop ? 'program' : 'browser'} cannot play this format. ${desktop ? '' : 'Use MP4 (H.264) or WebM, or the desktop program, which converts other files by itself.'}`.trim()) }
  const { fps, ...rest } = info
  return { name, kind: 'video', data: key, size: sizeOf(key), type: f?.type || 'video/mp4', ...rest, fps }
}
const EVEN = (v: number) => Math.max(16, Math.round(v / 2) * 2)
export async function importClip(f: File, sound = false) {
  say(`Reading ${f.name}...`)
  const { fps, ...asset } = await readClip(f.name, f), only = sound || !asset.w, id = uid(), t = now()
  await loadAssets({ ...project(), assets: { [id]: asset } })
  let made = '', first = false
  update((p) => {
    // The first video of an empty project decides the size of the canvas.
    first = !only && !p.layers.length && !p.audio
    if (first) { const k = Math.min(1, 3840 / Math.max(asset.w!, asset.h!)); p = { ...p, width: EVEN(asset.w! * k), height: EVEN(asset.h! * k), fps: [24, 25, 30, 50, 60].reduce((a, b) => (Math.abs(b - (fps ?? p.fps)) < Math.abs(a - (fps ?? p.fps)) ? b : a)), duration: 0.1 } }
    const seen = p.layers.filter((l): l is VideoLayer => l.type === 'video' && !l.soundOnly), before = only ? undefined : seen.at(-1)
    const start = only ? (t < p.duration - 0.05 ? t : 0) : before ? Math.max(...p.layers.filter((l) => l.row === before.row).map((l) => l.end)) : 0
    const l = makeVideo(id, asset.w ?? 0, asset.h ?? 0, asset.length!, { name: f.name.replace(/\.[^.]+$/, ''), start, end: start + asset.length!, soundOnly: only, ...(only ? { w: 100, h: 100 } : sizeFor(p, asset.w!, asset.h!, 'fit')), ...(before && { row: before.row }) })
    made = l.id
    // A video goes behind everything else, so that texts stay readable. The next ones follow it in the same row.
    const at = before ? p.layers.indexOf(before) + 1 : only ? p.layers.length : 0
    return { ...p, assets: { ...p.assets, [id]: asset }, layers: [...p.layers.slice(0, at), l, ...p.layers.slice(at)], duration: Math.max(p.duration, l.end) }
  })
  select([made])
  say(isLoose(asset.data) ? `${f.name} added. This browser has no room to keep it: save the project as a file before you close the page.` : only ? `${f.name} added as a sound clip.` : `${f.name} added${first ? `. The canvas is now ${project().width} × ${project().height}` : ''}. S splits it at the playhead, [ and ] cut off its start and end.`, isLoose(asset.data))
}

/** Clips that a command means: the selected ones, or else those under the playhead. */
function meant(test: (l: Layer) => boolean = () => true): string[] {
  const { selected, project: p } = get(), t = now(), chosen = p.layers.filter((l) => selected.includes(l.id) && test(l) && !l.locked)
  return (chosen.length ? chosen : p.layers.filter((l) => l.type === 'video' && !l.locked && test(l) && t >= l.start && t < l.end)).map((l) => l.id)
}
const isClip = (l: Layer) => l.type === 'video'
const none = (what: string) => { say(what, true) }
/** Changes the meant clips. What follows in their rows moves along when they get longer or shorter. */
export function editClips(fn: (l: VideoLayer) => VideoLayer, tag = '') {
  const ids = meant(isClip)
  if (!ids.length) { none('Select a video first, or move the playhead over one.'); return }
  update((p) => changeAndFollow(p, ids, (l) => (l.type === 'video' ? fn(l) : l)), tag)
}
export const setClipSpeed = (speed: number, tag = '') => editClips((l) => withSpeed(l, speed), tag)
export const turnClips = () => editClips((l) => (l.speed ? { ...l, reverse: !l.reverse } : l))

export function splitHere() {
  const t = now(), ids = meant((l) => t > l.start + 0.02 && t < l.end - 0.02)
  if (!ids.length) { none('Move the playhead over the layer that should be split.'); return }
  splitAt(t, ids)
}
/** Cuts off what lies before or after the playhead. */
export function trimHere(edge: 'start' | 'end') {
  const t = now(), ids = meant((l) => t > l.start + 0.02 && t < l.end - 0.02)
  if (!ids.length) { none('Move the playhead over the layer that should be cut.'); return }
  update((p) => ({ ...p, layers: p.layers.map((l) => (ids.includes(l.id) ? (edge === 'start' ? cutLeft(l, t) : cutRight(l, t)) : l)) }))
}
export function removeClosing() {
  const ids = get().selected
  if (!project().layers.some((l) => ids.includes(l.id) && !l.locked)) { none('Select what should be deleted.'); return }
  update((p) => removeAndClose(p, ids))
  select([])
}
/** Moves the clips of the rows together, so that nothing is empty between them. */
export function closeGaps() {
  const rows = new Set(project().layers.filter((l) => meant().includes(l.id)).map((l) => l.row))
  if (!rows.size) { none('Select a layer of the row first.'); return }
  update((p) => {
    const at = new Map<string, number>()
    for (const row of rows) {
      let end = 0, by = 0
      for (const l of p.layers.filter((x) => x.row === row).sort((a, b) => a.start - b.start)) { by += Math.max(0, l.start - by - end); at.set(l.id, by); end = Math.max(end, l.end - by) }
    }
    return { ...p, layers: p.layers.map((l) => (at.get(l.id) ? { ...l, start: l.start - at.get(l.id)!, end: l.end - at.get(l.id)! } : l)) }
  })
}
/** Ends the project where its last layer ends. */
export function endWithLast() {
  const end = Math.max(0, ...project().layers.map((l) => l.end))
  if (end < 0.1) { none('The project has no layers.'); return }
  update((p) => ({ ...p, duration: Math.round(end * 1000) / 1000 }))
}
export function freezeHere(hold = 2) {
  const [id] = meant((l) => l.type === 'video' && !l.soundOnly && l.speed > 0), done = id ? freezeAt(project(), id, now(), hold, uid) : null
  if (!done) { none('Move the playhead into a video. Its picture there is held.'); return }
  update(() => done.project)
  select([done.id])
  say(`The picture is held for ${hold} s. Drag its end for longer or shorter.`)
}
/** The sound becomes a clip of its own, which can be moved and cut without the picture. */
export function detachSound() {
  const ids = meant((l) => l.type === 'video' && !l.soundOnly && l.speed > 0 && !!project().assets[l.asset]?.sound), made: VideoLayer[] = [], row = uid()
  if (!ids.length) { none('Select a video with sound first.'); return }
  update((p) => ({ ...p, layers: [...p.layers.map((l) => {
    if (l.type !== 'video' || !ids.includes(l.id)) return l
    const { volume, ...tracks } = l.tracks
    made.push(makeVideo(l.asset, 100, 100, l.length, { name: `${l.name} sound`, row, start: l.start, end: l.end, trim: l.trim, speed: l.speed, reverse: l.reverse, volume: l.volume, fadeIn: l.fadeIn, fadeOut: l.fadeOut, keepPitch: l.keepPitch, soundOnly: true, tracks: volume ? { volume } : {} }))
    return { ...l, muted: true, tracks }
  }), ...made] }))
  select(made.map((l) => l.id))
  say('The sound is a clip of its own now. The video is muted.')
}
export function fitClips(how: 'fill' | 'fit') {
  const ids = meant((l) => isPicture(l) && !isSound(l))
  if (!ids.length) { none('Select a video or an image first.'); return }
  update((p) => ({ ...p, layers: p.layers.map((l) => (ids.includes(l.id) ? fitCanvas(p, l, how) : l)) }))
}
export const transitionName = (id: string) => TRANSITIONS.find(([x]) => x === id)?.[1] ?? id
export function joinNext(preset: string, seconds = 0.6) {
  const ids = meant(), p0 = project(), list = p0.layers.filter((l) => ids.includes(l.id)).sort((a, b) => a.start - b.start)
  let p = p0, n = 0
  // From the first on: each one pulls everything behind it along.
  for (const l of list) { const q = transition(p, l.id, preset, seconds); if (q) { p = q; n++ } }
  if (!n) { none('A transition needs another clip behind this one in the same row.'); return }
  update(() => p)
  const l = p.layers.find((x) => x.id === list[0].id)!
  seek(Math.max(0, l.end - seconds - 0.4))
  say(`${transitionName(preset)} added. Its time and easing are under In of the next clip.`)
}
/** Puts the selected layers into another row, or into a new one. */
export function toRow(row: string | null) {
  const ids = meant(), to = row ?? uid()
  update((p) => {
    const mine = p.layers.filter((l) => ids.includes(l.id)).map((l) => ({ ...l, row: to })), rest = p.layers.filter((l) => !ids.includes(l.id))
    const last = rest.findLastIndex((l) => l.row === to), at = last < 0 ? rest.length : last + 1
    return { ...p, layers: [...rest.slice(0, at), ...mine, ...rest.slice(at)] }
  })
}
/** Another file for the same clip. Cuts, effects and motions stay. */
export async function replaceClip(id: string) {
  const [f] = await openPicker('video/*,audio/*,.mkv,.mov,.avi,.mts')
  if (!f) return
  try {
    say(`Reading ${f.name}...`)
    const { fps: _fps, ...asset } = await readClip(f.name, f), key = uid()
    await loadAssets({ ...project(), assets: { [key]: asset } })
    update((p) => ({ ...p, assets: { ...p.assets, [key]: asset }, layers: p.layers.map((l) => {
      if (l.id !== id || l.type !== 'video') return l
      const trim = Math.min(l.trim, Math.max(0, asset.length! - 0.1)), longest = l.speed ? (asset.length! - trim) / l.speed : Infinity
      return { ...l, asset: key, length: asset.length!, trim, end: Math.min(l.end, l.start + longest), soundOnly: l.soundOnly || !asset.w, ...(asset.w && !l.soundOnly && { h: (l.w * asset.h!) / asset.w, crop: null }) }
    }) }))
    say(`The clip shows ${f.name} now.`)
  } catch (e) { fail(e) }
}
