import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import {
  AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_VERY_HIGH, WebMOutputFormat,
} from 'mediabunny'
import type { Project } from '../engine/types'
import { abortCheck, breathe, frameCount, frameSource, mixAudio, prepare, type Job, type RenderOptions } from './frames'

export async function encodeVideo(p: Project, kind: 'mp4' | 'webm', o: RenderOptions, job: Job): Promise<{ blob: Blob; note: string }> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video. Use a current Chrome, Edge, Firefox or Safari, or export a GIF.')
  await prepare(p)
  const alpha = kind === 'webm' && p.background.type === 'transparent'
  const src = frameSource(p, o, !alpha)
  const size = { width: src.width, height: src.height }
  const codec = await getFirstEncodableVideoCodec(kind === 'mp4' ? ['avc', 'hevc', 'av1', 'vp9'] : ['vp9', 'av1', 'vp8'], size)
  if (!codec) throw new Error(`This browser cannot encode ${kind.toUpperCase()} at ${size.width} × ${size.height}. Try a lower resolution or another format.`)
  const target = new BufferTarget()
  const output = new Output({ format: kind === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target })
  const video = new CanvasSource(src.canvas, { codec, quality: QUALITY_VERY_HIGH, alpha: alpha ? 'keep' : 'discard' })
  output.addVideoTrack(video, { frameRate: o.fps })
  let note = kind === 'mp4' && codec !== 'avc' ? `This browser has no H.264 encoder, so the file uses ${codec.toUpperCase()}. Some players may not open it.` : ''
  const sound = await mixAudio(p, job.signal)
  let audio: AudioBufferSource | null = null
  if (sound) {
    const ac = await getFirstEncodableAudioCodec(kind === 'mp4' ? ['aac', 'opus'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: 48000 })
    if (ac) {
      audio = new AudioBufferSource({ codec: ac, bitrate: 192000 })
      output.addAudioTrack(audio)
      if (kind === 'mp4' && ac !== 'aac') note += ' This browser has no AAC encoder, so the sound uses Opus. Some players may stay silent.'
    } else note += ' This browser cannot encode audio, so the file has no sound.'
  }
  await output.start()
  try {
    if (audio && sound) { await audio.add(sound); audio.close() }
    const n = frameCount(p, o.fps)
    for (let i = 0; i < n; i++) {
      abortCheck(job.signal)
      await src.draw(i)
      await video.add(i / o.fps, 1 / o.fps)
      job.progress((i + 1) / n)
      if (i % 4 === 0) await breathe()
    }
    await output.finalize()
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw e
  } finally { src.close() }
  return { blob: new Blob([target.buffer!], { type: `video/${kind}` }), note: note.trim() }
}

export async function encodeGif(p: Project, o: RenderOptions, job: Job): Promise<Blob> {
  await prepare(p)
  const src = frameSource(p, o, true), gif = GIFEncoder(), n = frameCount(p, o.fps)
  // GIF delays are whole hundredths of a second, so the rounding error is carried over.
  let shown = 0
  try { for (let i = 0; i < n; i++) {
    abortCheck(job.signal)
    await src.draw(i)
    const { data } = src.ctx.getImageData(0, 0, src.width, src.height)
    const palette = quantize(data, 256), until = Math.round(((i + 1) / o.fps) * 100)
    gif.writeFrame(applyPalette(data, palette), src.width, src.height, { palette, delay: (until - shown) * 10, repeat: 0 })
    shown = until
    job.progress((i + 1) / n)
    await breathe()
  } } finally { src.close() }
  gif.finish()
  return new Blob([gif.bytes()], { type: 'image/gif' })
}

export async function encodePng(p: Project, time: number, size: number): Promise<Blob> {
  await prepare(p)
  const src = frameSource(p, { height: size, fps: 1, motionBlur: 1 }, false)
  try { await src.draw(time) } finally { src.close() }
  return new Promise((ok, no) => src.canvas.toBlob((b) => (b ? ok(b) : no(new Error('The image could not be made.'))), 'image/png'))
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80) || 'Untitled'
