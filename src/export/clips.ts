import { AudioBufferSink, VideoSampleSink, type Input, type VideoSample } from 'mediabunny'
import { sourceAt, usedPart, volumeAt } from '../engine/clip'
import type { Images } from '../engine/render'
import { stretch } from '../engine/stretch'
import type { Project, VideoLayer } from '../engine/types'
import { closeElement, openElement, openVideo, seekElement, videoUrl } from '../video'

/** The clips that have a picture. */
export const seenClips = (p: Project) => p.layers.filter((l): l is VideoLayer => l.type === 'video' && !l.soundOnly && l.visible)
/** Time inside a layer, with the steps of a layer that moves like stop motion. */
export const steppedTime = (l: VideoLayer, t: number) => (l.choppy > 0 ? Math.floor(t * l.choppy + 1e-6) / l.choppy : t)

interface Reader { at(t: number): Promise<CanvasImageSource | null>; close(): void }
/** WebM rounds times to milliseconds, so a picture may begin a little later than it should. */
const EPS = 0.0012
const surface = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return { c, x: c.getContext('2d')! } }

/** Exact pictures of a file, decoded one after the other. Going back is possible, but slower. */
function sampleReader(sink: VideoSampleSink, first: number, w: number, h: number, backwards: boolean): Reader {
  const { c, x } = surface(w, h)
  let run: AsyncGenerator<VideoSample, void, unknown> | null = null, now: VideoSample | null = null, next: VideoSample | null = null, shown = NaN
  /** For playing backwards: the pictures before the present one. */
  let held: { t: number; end: number; s: ReturnType<typeof surface> }[] = [], spare: ReturnType<typeof surface>[] = []
  const stop = async () => { now?.close(); next?.close(); now = next = null; const r = run; run = null; await r?.return() }
  const show = (s: VideoSample) => { if (s.timestamp !== shown) { x.clearRect(0, 0, w, h); s.draw(x, 0, 0, w, h); shown = s.timestamp } }
  const back = async (t: number) => {
    const hit = () => held.find((f) => t >= f.t - EPS && t < f.end - EPS)
    if (!hit()) {
      spare = [...spare, ...held.map((f) => f.s)]
      held = []
      for await (const s of sink.samples(Math.max(first, t - 0.6), t + EPS * 2)) {
        if (held.length >= 16) spare.push(held.shift()!.s)
        const to = spare.pop() ?? surface(w, h)
        to.x.clearRect(0, 0, w, h)
        s.draw(to.x, 0, 0, w, h)
        const last = held.at(-1)
        if (last) last.end = s.timestamp
        held.push({ t: s.timestamp, end: Infinity, s: to })
        s.close()
      }
    }
    return hit()?.s.c ?? null
  }
  return {
    async at(want) {
      const t = Math.max(first, want)
      if (backwards) return back(t)
      if (!run || !now || t < now.timestamp - EPS || t > now.timestamp + 4) {
        await stop()
        run = sink.samples(t)
        now = (await run.next()).value ?? null
        next = now ? (await run.next()).value ?? null : null
        if (!now) return shown === shown ? c : null
      }
      while (next && next.timestamp <= t + EPS) { now?.close(); now = next; next = (await run!.next()).value ?? null }
      show(now!)
      return c
    },
    close() { void stop(); held = []; spare = [] },
  }
}
/** For formats that the browser plays but does not hand out picture by picture. */
async function elementReader(key: string, length: number): Promise<Reader> {
  const el = await openElement(key)
  return { async at(t) { await seekElement(el, Math.min(t + EPS, Math.max(0, length - 0.01))); return el }, close: () => closeElement(el) }
}

/** Gives every clip its picture for a moment of the project. `images` holds those of the image layers. */
export function clipReader(p: Project, images: Images) {
  const all: Images = new Map(images), clips = seenClips(p), inputs = new Map<string, Input>(), readers = new Map<string, Promise<Reader>>()
  const open = (l: VideoLayer) => {
    const { data: key } = p.assets[l.asset]
    let r = readers.get(l.id)
    if (!r) readers.set(l.id, r = (async () => {
      const input = inputs.get(key) ?? openVideo(key)
      inputs.set(key, input)
      const track = await input.getPrimaryVideoTrack().catch(() => null)
      if (!track || !(await track.canDecode())) return elementReader(key, l.length)
      return sampleReader(new VideoSampleSink(track), await track.getFirstTimestamp(), await track.getDisplayWidth(), await track.getDisplayHeight(), l.reverse)
    })())
    return r
  }
  return {
    images: all,
    /** `time` is in seconds of the project. */
    async at(time: number) {
      await Promise.all(clips.map(async (l) => {
        // Late copies are still visible for a while after the end.
        const tail = l.copies ? Math.max(0, l.copies.delay) * l.copies.count : 0
        if (time < l.start || time >= l.end + tail) {
          if (time >= l.end + tail && readers.has(l.id)) { const r = readers.get(l.id)!; readers.delete(l.id); all.delete(l.id); (await r).close() }
          return
        }
        const picture = await (await open(l)).at(sourceAt(l, steppedTime(l, Math.min(time, l.end - 1e-3) - l.start)))
        if (picture) all.set(l.id, picture); else all.delete(l.id)
      }))
    },
    close() { for (const r of readers.values()) r.then((x) => x.close(), () => {}); for (const i of inputs.values()) i.dispose() },
  }
}

/** The sound of a clip as it is heard: cut, at its speed and in its direction, still without volume. Null when it has none. */
export async function clipSound(p: Project, l: VideoLayer): Promise<AudioBuffer | null> {
  const asset = p.assets[l.asset]
  if (!asset?.sound || !l.speed) return null
  const { from, to } = usedPart(l), input = openVideo(asset.data)
  let parts: Float32Array<ArrayBuffer>[], rate: number
  try {
    const track = await input.getPrimaryAudioTrack().catch(() => null)
    if (track && (await track.canDecode())) {
      rate = await track.getSampleRate()
      const n = Math.max(1, Math.round((to - from) * rate))
      parts = Array.from({ length: Math.min(2, await track.getNumberOfChannels()) }, () => new Float32Array(n))
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, to)) {
        const at = Math.round((timestamp - from) * rate)
        parts.forEach((out, c) => { const d = buffer.getChannelData(c), skip = Math.max(0, -at); if (at + skip < n && skip < d.length) out.set(d.subarray(skip, Math.min(d.length, n - at)), at + skip) })
      }
    } else {
      const whole = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await (await fetch(videoUrl(asset.data)!)).arrayBuffer())
      rate = whole.sampleRate
      parts = Array.from({ length: Math.min(2, whole.numberOfChannels) }, (_, c) => whole.getChannelData(c).slice(Math.round(from * rate), Math.max(Math.round(from * rate) + 1, Math.round(to * rate))))
    }
  } catch { return null } finally { input.dispose() }
  if (l.reverse) parts.forEach((d) => d.reverse())
  if (l.speed !== 1 && l.keepPitch) parts = stretch(parts, l.speed, rate)
  // Without keeping the pitch the samples are simply read at another pace, like a tape.
  const pace = l.speed !== 1 && !l.keepPitch ? rate * l.speed : rate, n = Math.max(1, parts[0].length)
  if (pace === rate) { const out = new AudioBuffer({ length: n, numberOfChannels: parts.length, sampleRate: rate }); parts.forEach((d, c) => out.copyToChannel(d, c)); return out }
  const src = new AudioBuffer({ length: n, numberOfChannels: parts.length, sampleRate: rate })
  parts.forEach((d, c) => src.copyToChannel(d, c))
  const ctx = new OfflineAudioContext(parts.length, Math.max(1, Math.ceil((n / rate / l.speed) * 48000)), 48000), node = ctx.createBufferSource()
  node.buffer = src
  node.playbackRate.value = l.speed
  node.connect(ctx.destination)
  node.start()
  return ctx.startRendering()
}
/** Volume over time in steps of 10 ms, for the sound card. */
export const volumeCurve = (l: VideoLayer) => Float32Array.from({ length: Math.max(2, Math.ceil((l.end - l.start) * 100)) }, (_, i) => volumeAt(l, (i / Math.max(1, Math.ceil((l.end - l.start) * 100) - 1)) * (l.end - l.start - 1e-4)))
export const heardClips = (p: Project) => p.layers.filter((l): l is VideoLayer => l.type === 'video' && l.visible && !l.muted && l.speed > 0 && !!p.assets[l.asset]?.sound && l.start < p.duration && (l.volume > 0 || !!l.tracks.volume?.length))
