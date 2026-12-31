import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, CustomSource, Input } from 'mediabunny'
import { dbDrop, dbGet, dbHas, dbKeys, dbPut } from './db'
import { desktop } from './desktop'
import { videosOf } from './engine/pack'
import type { Asset, Project } from './engine/types'
import { uid } from './engine/project'

// The files of videos and sound clips. A project only holds their key. A browser keeps them in its database, the program as files on the disk
// (electron/videos.cjs), so that a long video never has to fit into memory.

interface Stored { url: string; size: number; blob: Blob | null }
const files = new Map<string, Stored>()
/** Those that the browser had no room for. They are gone after a reload. */
const loose = new Set<string>()

const hold = (key: string, blob: Blob) => { files.set(key, { url: URL.createObjectURL(blob), size: blob.size, blob }) }
export const videoUrl = (key: string) => files.get(key)?.url
/** Makes a file ready to use. Returns false when it is not on this device. */
export async function findVideo(key: string): Promise<boolean> {
  if (files.has(key)) return true
  if (desktop) {
    const size = await desktop.videoSize(key)
    if (size === null) return false
    files.set(key, { url: `app://kinetype/videos/${key.slice(6)}`, size, blob: null })
    return true
  }
  const blob = await dbGet<Blob>(key).catch(() => undefined)
  if (!(blob instanceof Blob)) return false
  hold(key, blob)
  return true
}
/** Keeps a new file and returns its key. */
export async function keepVideo(f: Blob): Promise<string> {
  if (desktop) { const key = await desktop.videoAdd(f as File); await findVideo(key); return key }
  const key = `video:${uid()}${uid()}`
  hold(key, f)
  await store(key)
  return key
}
async function store(key: string) {
  const { blob } = files.get(key)!
  try { await dbPut(key, blob); loose.delete(key) } catch { loose.add(key) }
}
/** Like findVideo, for a file that has to be there. */
export async function takeFile(key: string) { if (!(await findVideo(key))) throw new Error('The video could not be kept.') }
export const sizeOf = (key: string) => files.get(key)?.size ?? 0
export async function dropVideo(key: string) {
  const f = files.get(key)
  if (f?.blob) URL.revokeObjectURL(f.url)
  files.delete(key)
  if (!desktop) await dbDrop(key).catch(() => {})
}
export const isLoose = (key: string) => loose.has(key)
/** Before the project is kept in the browser: another tab may have cleaned up what this one uses. */
export async function holdVideos(p: Project) {
  if (desktop) return
  for (const { key } of videosOf(p)) if (files.has(key) && !loose.has(key) && !(await dbHas(key))) await store(key)
}
/** Removes files that the open project does not use. Only at the start, when there is nothing to undo. */
export async function cleanVideos(p: Project) {
  const used = new Set(videosOf(p).map((v) => v.key))
  if (desktop) { await desktop.videoClean([...used]); return }
  for (const key of await dbKeys()) if (typeof key === 'string' && key.startsWith('video:') && !used.has(key)) await dbDrop(key)
}

/** Files for saving, in the order of `videosOf`. */
export const blobsOf = (p: Project) => videosOf(p).map(({ key }) => { const b = files.get(key)?.blob; if (!b) throw new Error('A video of this project is missing on this device, so it cannot be saved with it. Replace or delete the clip.'); return b })
/** Takes the videos out of an opened project file. */
export async function takeVideos(p: Project, from: Blob, at: number) {
  for (const { key, size, type } of videosOf(p)) {
    if (!size || at + size > from.size) throw new Error('This project file is not complete.')
    if (!(await findVideo(key))) { hold(key, from.slice(at, at + size, type)); await store(key) }
    at += size
  }
}

/** Reads single parts of a file. Whoever opens one has to dispose of it. */
export function openVideo(key: string): Input {
  const f = files.get(key)
  if (!f) throw new Error('The file of this clip is missing on this device.')
  const read = async (start: number, end: number) => {
    const r = await fetch(f.url, { headers: { Range: `bytes=${start}-${end - 1}` } })
    if (r.status !== 206) throw new Error('The video could not be read.')
    return new Uint8Array(await r.arrayBuffer())
  }
  return new Input({ formats: ALL_FORMATS, source: f.blob ? new BlobSource(f.blob) : new CustomSource({ getSize: () => f.size, read, prefetchProfile: 'fileSystem', maxCacheSize: 32 << 20 }) })
}

const waitFor = (el: HTMLVideoElement, event: string, ms = 15000) => new Promise<void>((ok, no) => {
  const end = (fn: () => void) => () => { clearTimeout(timer); el.removeEventListener(event, good); el.removeEventListener('error', bad); fn() }
  const good = end(ok), bad = end(() => no(new Error('unreadable'))), timer = setTimeout(bad, ms)
  el.addEventListener(event, good)
  el.addEventListener('error', bad)
})
/** A player of the browser for one file, ready to show a picture. */
export async function openElement(key: string): Promise<HTMLVideoElement> {
  const el = document.createElement('video')
  el.muted = true
  el.preload = 'auto'
  el.playsInline = true
  const ready = waitFor(el, 'loadeddata')
  el.src = videoUrl(key) ?? ''
  await ready
  return el
}
export async function seekElement(el: HTMLVideoElement, t: number) {
  if (Math.abs(el.currentTime - t) < 1e-4 && !el.seeking && el.readyState >= 2) return
  const done = waitFor(el, 'seeked')
  el.currentTime = t
  await done
}
export const closeElement = (el: HTMLVideoElement) => { el.pause(); el.removeAttribute('src'); el.load() }

export interface Probe { length: number; w: number; h: number; sound: boolean; fps?: number }
/** What is in a file. Null when this browser cannot play it. */
export async function probe(key: string): Promise<Probe | null> {
  let el: HTMLVideoElement | null = null
  try {
    el = await openElement(key)
    const out: Probe = { length: el.duration, w: el.videoWidth, h: el.videoHeight, sound: true }
    const input = openVideo(key)
    try {
      out.sound = !!(await input.getPrimaryAudioTrack())
      // Recordings of a browser do not tell their length.
      if (!Number.isFinite(out.length)) out.length = await input.computeDuration()
      // Then the picture has a format that is not known here, and only the sound plays.
      const picture = await input.getPrimaryVideoTrack()
      if (!out.w && picture) return null
      if (picture) out.fps = (await picture.computePacketStats(60)).averagePacketRate
    } catch { /* the player of the browser knows more formats */ } finally { input.dispose() }
    return Number.isFinite(out.length) && out.length > 0 ? out : null
  } catch { return null } finally { if (el) closeElement(el) }
}

/** Small pictures and the loudness of a file for the timeline. They arrive bit by bit. */
export interface Strip { step: number; thumbs: (CanvasImageSource | undefined)[]; ratio: number; /** Loudest value of every 1/50 s. */ peaks: Float32Array | null }
const strips = new Map<string, Strip>()
const watch = new Set<() => void>()
export const onStrips = (f: () => void) => { watch.add(f); return () => { watch.delete(f) } }
const told = () => watch.forEach((f) => f())
export const PEAKS = 50, THUMB = 40
let queue: Promise<unknown> = Promise.resolve()
export function stripOf(a: Asset): Strip | undefined {
  const known = strips.get(a.data)
  if (known || !files.has(a.data)) return known
  const length = a.length ?? 0, n = a.w ? Math.min(120, Math.max(1, Math.ceil(length))) : 0
  const strip: Strip = { step: n ? length / n : 1, thumbs: Array(n), ratio: a.w && a.h ? a.w / a.h : 1, peaks: null }
  strips.set(a.data, strip)
  // One file at a time, so that the preview stays smooth.
  queue = queue.then(() => fill(a, strip, n)).catch(() => { /* only a decoration */ })
  return strip
}
async function fill(a: Asset, strip: Strip, n: number) {
  const input = openVideo(a.data), times = Array.from({ length: n }, (_, i) => (i + 0.5) * strip.step)
  try {
    if (n) {
      const track = await input.getPrimaryVideoTrack().catch(() => null)
      if (track && (await track.canDecode())) {
        let i = 0
        const sink = new CanvasSink(track, { height: THUMB * 2, poolSize: 0 }), first = await track.getFirstTimestamp()
        for await (const c of sink.canvasesAtTimestamps(times.map((t) => Math.max(first, t)))) { strip.thumbs[i++] = c?.canvas; if (i % 6 === 0) told() }
      } else {
        const el = await openElement(a.data)
        for (const [i, t] of times.entries()) {
          await seekElement(el, t)
          const c = document.createElement('canvas')
          c.height = THUMB * 2; c.width = Math.max(1, Math.round(c.height * strip.ratio))
          c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height)
          strip.thumbs[i] = c
          if (i % 6 === 0) told()
        }
        closeElement(el)
      }
      told()
    }
    const audio = a.sound ? await input.getPrimaryAudioTrack().catch(() => null) : null
    if (audio && (await audio.canDecode())) {
      const peaks = strip.peaks = new Float32Array(Math.ceil((a.length ?? 0) * PEAKS) + 1)
      let last = performance.now()
      for await (const { buffer, timestamp } of new AudioBufferSink(audio).buffers()) {
        const d = buffer.getChannelData(0), k = PEAKS / buffer.sampleRate, from = timestamp * PEAKS
        for (let i = 0; i < d.length; i += 4) { const at = Math.floor(from + i * k), v = Math.abs(d[i]); if (at >= 0 && at < peaks.length && v > peaks[at]) peaks[at] = v }
        if (performance.now() - last > 60) { last = performance.now(); told(); await new Promise((r) => setTimeout(r)) }
      }
      told()
    }
  } finally { input.dispose() }
}
