import { renderFrame } from '../engine/render'
import type { Project } from '../engine/types'
import { clipReader, clipSound, heardClips, volumeCurve } from './clips'
import { audioBuffer, images, loadAssets, loadFonts } from '../media'

export interface RenderOptions { height: number; fps: number; motionBlur: number }
export interface Job { signal: AbortSignal; progress: (done: number) => void }

/** `size` is the length of the short side. Video codecs need even dimensions. */
export function outputSize(p: Project, size: number) {
  const k = size / Math.min(p.width, p.height), even = (v: number) => Math.max(2, Math.round((v * k) / 2) * 2)
  return { width: even(p.width), height: even(p.height) }
}
export const frameCount = (p: Project, fps: number) => Math.max(1, Math.round(p.duration * fps))

export async function prepare(p: Project) {
  await loadAssets(p)
  await loadFonts(p)
}

/** Returns a canvas and a function that draws frame n on it. `close` frees the videos. */
export function frameSource(p: Project, o: RenderOptions, opaque: boolean) {
  const { width, height } = outputSize(p, o.height)
  const canvas = document.createElement('canvas'), sub = document.createElement('canvas')
  canvas.width = sub.width = width
  canvas.height = sub.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!, sctx = sub.getContext('2d')!
  const px = height / p.height, n = Math.max(1, o.motionBlur), clips = clipReader(p, images)
  const draw = async (frame: number) => {
    await clips.at(frame / o.fps)
    if (n === 1) renderFrame(ctx, p, frame / o.fps, px, clips.images)
    else {
      // Averages n moments inside half a frame (a 180 degree shutter).
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 1 / n
      for (let i = 0; i < n; i++) {
        renderFrame(sctx, p, (frame + (i / n) * 0.5) / o.fps, px, clips.images)
        ctx.drawImage(sub, 0, 0)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    if (opaque) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  return { canvas, ctx, width, height, draw, close: clips.close }
}

/** Mixes the music and the sound of all clips into one buffer as long as the project. Null when there is nothing to hear. */
export async function mixAudio(p: Project, signal?: AbortSignal): Promise<AudioBuffer | null> {
  const a = p.audio, buf = a && audioBuffer(a.asset), heard = heardClips(p), rate = 48000
  if (!buf && !heard.length) return null
  const ctx = new OfflineAudioContext(2, Math.ceil(p.duration * rate), rate)
  if (a && buf) {
    const src = ctx.createBufferSource(), gain = ctx.createGain()
    src.buffer = buf
    gain.gain.value = a.volume
    if (a.fadeOut > 0) {
      gain.gain.setValueAtTime(a.volume, Math.max(0, p.duration - a.fadeOut))
      gain.gain.linearRampToValueAtTime(0, p.duration)
    }
    src.connect(gain).connect(ctx.destination)
    src.start(Math.max(0, a.start), a.trim + Math.max(0, -a.start))
  }
  let any = !!buf
  for (const l of heard) {
    if (signal) abortCheck(signal)
    const sound = await clipSound(p, l)
    if (!sound) continue
    any = true
    const src = ctx.createBufferSource(), gain = ctx.createGain()
    src.buffer = sound
    gain.gain.setValueCurveAtTime(volumeCurve(l), l.start, l.end - l.start)
    src.connect(gain).connect(ctx.destination)
    src.start(l.start, 0, l.end - l.start)
  }
  return any ? ctx.startRendering() : null
}

export function wav(b: AudioBuffer): ArrayBuffer {
  const n = b.length, ch = b.numberOfChannels, out = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, b.sampleRate, true)
  out.setUint32(28, b.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true)
  text(36, 'data'); out.setUint32(40, n * ch * 2, true)
  const data = Array.from({ length: ch }, (_, i) => b.getChannelData(i))
  for (let i = 0, at = 44; i < n; i++) for (let c = 0; c < ch; c++, at += 2) out.setInt16(at, Math.max(-1, Math.min(1, data[c][i])) * 32767, true)
  return out.buffer
}

export const breathe = () => new Promise<void>((r) => setTimeout(r))
export const abortCheck = (s: AbortSignal) => { if (s.aborted) throw new DOMException('Cancelled', 'AbortError') }
