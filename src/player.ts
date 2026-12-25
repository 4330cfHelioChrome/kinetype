import { useSyncExternalStore } from 'react'
import { audioBuffer } from './media'
import { project, subscribe as onStore } from './store'

let time = 0, playing = false, looping = true
let snap = { time, playing, looping }
const subs = new Set<() => void>()
const emit = () => { snap = { time, playing, looping }; subs.forEach((f) => f()) }

export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const usePlayer = <T,>(pick: (s: typeof snap) => T): T => useSyncExternalStore(subscribe, () => pick(snap))
export const now = () => time
export const isPlaying = () => playing

let ac: AudioContext | null = null
export const audioContext = () => (ac ??= new AudioContext())
let node: AudioBufferSourceNode | null = null
let gain: GainNode | null = null
let clock0 = 0, time0 = 0, raf = 0

const clock = () => (node && ac ? ac.currentTime : performance.now() / 1000)

function startAudio() {
  const a = project().audio, buf = a && audioBuffer(a.asset)
  if (!a || !buf) return
  const ctx = audioContext()
  void ctx.resume()
  node = ctx.createBufferSource()
  node.buffer = buf
  gain = ctx.createGain()
  gain.gain.value = a.volume
  node.connect(gain).connect(ctx.destination)
  const offset = time - a.start
  if (offset >= 0) node.start(0, Math.min(buf.duration, a.trim + offset))
  else node.start(ctx.currentTime - offset, a.trim)
}
function stopAudio() {
  try { node?.stop() } catch { /* not started */ }
  node?.disconnect()
  node = null
}
function anchor() {
  stopAudio()
  startAudio()
  clock0 = clock()
  time0 = time
}
function tick() {
  if (!playing) return
  const end = project().duration
  time = time0 + clock() - clock0
  if (time >= end) {
    if (looping) { time = 0; anchor() }
    else { time = end; pause(); return }
  }
  emit()
  raf = requestAnimationFrame(tick)
}
export async function play() {
  if (playing) return
  if (project().audio) await audioContext().resume()
  if (time >= project().duration - 0.001) time = 0
  playing = true
  anchor()
  emit()
  raf = requestAnimationFrame(tick)
}
export function pause() {
  playing = false
  cancelAnimationFrame(raf)
  stopAudio()
  time = Math.min(project().duration, Math.max(0, time))
  emit()
}
export const toggle = () => (playing ? pause() : void play())
export function seek(t: number) {
  const p = project()
  time = Math.min(p.duration, Math.max(0, Math.round(t * p.fps) / p.fps))
  if (playing) anchor()
  emit()
}
export const step = (frames: number) => { pause(); seek(time + frames / project().fps) }
export const setLooping = (v: boolean) => { looping = v; emit() }

// Audio settings changed or the project got shorter while playing.
let audioRef = project().audio
onStore(() => {
  const p = project()
  if (time > p.duration) seek(p.duration)
  if (p.audio !== audioRef) {
    audioRef = p.audio
    if (playing) anchor()
  }
})
