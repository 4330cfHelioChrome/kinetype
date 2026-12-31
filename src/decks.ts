import { clipSound, steppedTime } from './export/clips'
import { sourceAt, volumeAt } from './engine/clip'
import type { Project, VideoLayer } from './engine/types'
import { images, mediaChanged } from './media'
import { closeElement, videoUrl } from './video'

// Plays the clips in the preview. Every clip near the playhead has a player of the browser that follows the clock of the project.
// Exports do not use this: they decode every single picture (export/clips.ts).

interface Deck { el: HTMLVideoElement; asset: string; canvas: HTMLCanvasElement; gain: GainNode | null; used: number; /** Step of a layer in stop motion that is shown. */ step: number; fresh: boolean }
const decks = new Map<string, Deck>()
/** Sound of clips that run backwards. A browser cannot play that, so it is made beforehand. */
const turned = new Map<string, { of: string; sound: AudioBuffer | null; ready: boolean; node: AudioBufferSourceNode | null; gain: GainNode | null; from: number }>()
const AHEAD = 1.5, MOST = 8
let count = 0

function take(d: Deck, id: string) {
  const { el, canvas } = d
  if (el.readyState < 2 || el.seeking || !el.videoWidth) return false
  if (canvas.width !== el.videoWidth || canvas.height !== el.videoHeight) { canvas.width = el.videoWidth; canvas.height = el.videoHeight }
  const x = canvas.getContext('2d')!
  x.clearRect(0, 0, canvas.width, canvas.height)
  x.drawImage(el, 0, 0)
  // A copy, because a player shows nothing at all while it looks for another moment.
  images.set(id, canvas)
  return true
}
function deckOf(l: VideoLayer, key: string): Deck | null {
  const old = decks.get(l.id)
  if (old?.asset === key) return old
  if (old) drop(l.id)
  const url = videoUrl(key)
  if (!url) return null
  const el = document.createElement('video')
  el.preload = 'auto'
  el.playsInline = true
  el.muted = true
  el.src = url
  const d: Deck = { el, asset: key, canvas: document.createElement('canvas'), gain: null, used: 0, step: -1, fresh: true }
  const show = () => { if (decks.get(l.id) !== d) return; if (el.paused && take(d, l.id)) { d.fresh = false; mediaChanged() } again?.() }
  el.addEventListener('loadeddata', show)
  el.addEventListener('seeked', show)
  decks.set(l.id, d)
  return d
}
function drop(id: string) {
  const d = decks.get(id)
  if (!d) return
  decks.delete(id)
  images.delete(id)
  d.gain?.disconnect()
  closeElement(d.el)
}
const quiet = (id: string) => { const r = turned.get(id); if (!r?.node) return; try { r.node.stop() } catch { /* not started */ } r.node.disconnect(); r.gain?.disconnect(); r.node = null }

/** Asks for the pictures of the moment once more, when the player was still busy with the one before. */
let again: (() => void) | null = null
/**
 * Brings all clips to the moment `t`. `rate` is the speed of the preview. `sound` gives the sound card; it is only asked for when something is heard.
 */
export function syncClips(p: Project, t: number, playing: boolean, rate: number, sound: () => AudioContext) {
  again = () => syncClips(p, t, false, rate, sound)
  if (playing) again = null
  const near = new Set<string>()
  for (const l of p.layers) {
    if (l.type !== 'video') continue
    const inside = t >= l.start && t < l.end, tail = l.copies ? Math.max(0, l.copies.delay) * l.copies.count : 0
    if (l.reverse) backwards(p, l, t, playing && inside, rate, sound)
    else turned.delete(l.id)
    if (!l.visible || t < l.start - AHEAD || t >= l.end + tail || (l.soundOnly && !playing)) { const d = decks.get(l.id); if (d && !d.el.paused) d.el.pause(); if (d) d.el.muted = true; continue }
    const key = p.assets[l.asset]?.data, d = key ? deckOf(l, key) : null
    if (!d) continue
    near.add(l.id)
    d.used = ++count
    const { el } = d, local = Math.min(Math.max(0, t - l.start), l.end - l.start - 1e-3), want = Math.min(sourceAt(l, steppedTime(l, local)) + 0.0012, Math.max(0, l.length - 0.02)), pace = l.speed * rate
    const run = playing && inside && !l.reverse && pace >= 0.0625 && pace <= 16 && sourceAt(l, local) < l.length - 0.03
    if (!run) {
      if (!el.paused) el.pause()
      el.muted = true
      if (el.readyState >= 1 && !el.seeking && Math.abs(el.currentTime - want) > 0.004) el.currentTime = want
      else if (d.fresh || !images.has(l.id)) { if (take(d, l.id)) d.fresh = false }
      continue
    }
    const real = sourceAt(l, local), off = real - el.currentTime
    // Small differences are caught up quietly, large ones with a jump.
    if (el.readyState >= 1 && !el.seeking && (Math.abs(off) > 0.25 * Math.max(1, pace) || (el.paused && Math.abs(off) > 0.03))) el.currentTime = real
    el.playbackRate = Math.min(16, Math.max(0.0625, pace * (1 + (el.seeking || Math.abs(off) < 0.02 ? 0 : Math.max(-0.06, Math.min(0.06, off))))))
    el.preservesPitch = l.keepPitch
    const loud = volumeAt(l, local)
    if (loud > 0 || d.gain) {
      const ctx = sound()
      if (!d.gain) { d.gain = ctx.createGain(); d.gain.gain.value = 0; ctx.createMediaElementSource(el).connect(d.gain).connect(ctx.destination) }
      d.gain.gain.setTargetAtTime(loud, ctx.currentTime, 0.01)
    }
    el.muted = !(loud > 0 || d.gain)
    if (el.paused) void el.play().catch(() => { /* stopped again before it began */ })
    const step = l.choppy > 0 ? Math.floor(local * l.choppy + 1e-6) : -1
    if (!l.soundOnly && (step < 0 || step !== d.step) && take(d, l.id)) d.step = step
  }
  // Players cost memory. Those that were not needed for the longest time go first.
  const idle = [...decks].filter(([id]) => !near.has(id)).sort((a, b) => a[1].used - b[1].used)
  for (const [id] of idle) if (decks.size > MOST || !p.layers.some((l) => l.id === id)) drop(id)
  if (!playing) for (const id of turned.keys()) quiet(id)
}

function backwards(p: Project, l: VideoLayer, t: number, on: boolean, rate: number, sound: () => AudioContext) {
  const of = JSON.stringify([l.asset, l.trim, l.start - l.end, l.speed, l.keepPitch])
  let r = turned.get(l.id)
  if (r?.of !== of) {
    quiet(l.id)
    // Only when it is about to be heard: a value that is being dragged would start this again and again.
    if (!on || l.muted) return
    const made: typeof r = { of, sound: null, ready: false, node: null, gain: null, from: 0 }
    turned.set(l.id, made)
    void clipSound(p, l).then((b) => { made.sound = b; made.ready = true }, () => { made.ready = true })
    r = made
  }
  const loud = volumeAt(l, t - l.start)
  if (!on || !r.sound || (!loud && !r.node)) { if (!on) quiet(l.id); return }
  const ctx = sound(), at = t - l.start
  if (r.node && Math.abs(r.from + ctx.currentTime * rate - at) > 0.12) quiet(l.id)
  if (!r.node) {
    r.node = ctx.createBufferSource()
    r.node.buffer = r.sound
    r.node.playbackRate.value = rate
    r.gain = ctx.createGain()
    r.node.connect(r.gain).connect(ctx.destination)
    r.node.start(0, Math.min(at, r.sound.duration))
    r.from = at - ctx.currentTime * rate
  }
  r.gain!.gain.setTargetAtTime(loud, ctx.currentTime, 0.01)
}
