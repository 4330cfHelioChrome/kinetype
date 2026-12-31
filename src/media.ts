import { clearLayouts, fontOf, type Images } from './engine/render'
import { mixDown } from './engine/beats'
import type { Project } from './engine/types'
import { findVideo } from './video'

/** Decoded versions of the files embedded in a project. */
export const images: Images = new Map()
const buffers = new Map<string, AudioBuffer>()
const mono = new Map<string, Float32Array>()
const pending = new Map<string, Promise<void>>()
const subs = new Set<() => void>()
let version = 0
export const mediaVersion = () => version
export const onMedia = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const mediaChanged = () => { version++; subs.forEach((f) => f()) }

export const audioBuffer = (id: string) => buffers.get(id)
/** Keeps a sound that was mixed, or removes it. */
export function putAudio(id: string, b: AudioBuffer | null) { mono.delete(id); if (b) buffers.set(id, b); else buffers.delete(id) }
export function audioMono(id: string) {
  const b = buffers.get(id)
  if (b && !mono.has(id)) mono.set(id, mixDown(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i))))
  return mono.get(id)
}

export const readDataUrl = (f: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(r.result as string)
  r.onerror = () => no(new Error('The file could not be read.'))
  r.readAsDataURL(f)
})
function bytes(dataUrl: string): ArrayBuffer {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export async function decodeAudio(data: string): Promise<AudioBuffer> {
  try { return await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes(data)) } catch { throw new Error('This audio file cannot be read. Try MP3, WAV, M4A or OGG.') }
}
export async function decodeImage(data: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = data
  try { await img.decode() } catch { throw new Error('This image cannot be read. Try PNG, JPG, WebP or SVG.') }
  return img
}

/** Decodes everything the project embeds. Safe to call often; each file is decoded once. */
export async function loadAssets(p: Project) {
  await Promise.all(Object.entries(p.assets).map(([id, a]) => {
    let job = pending.get(id)
    if (!job) {
      job = (async () => {
        if (a.kind === 'image') images.set(id, await decodeImage(a.data))
        else if (a.kind === 'audio') buffers.set(id, await decodeAudio(a.data))
        else if (a.kind === 'video') { if (!(await findVideo(a.data))) { pending.delete(id); throw new Error('The file of this clip is missing on this device.') } } else {
          // The full range of weights lets variable fonts vary, and keeps the browser from thickening the others.
          const face = new FontFace(a.name, bytes(a.data), { weight: '100 900' })
          await face.load()
          document.fonts.add(face)
          clearLayouts()
        }
        mediaChanged()
      })().catch((e) => console.error(a.name, e))
      pending.set(id, job)
    }
    return job
  }))
}

/** Frees the decoded images and sounds of a project that was only looked at. `keep` is the project that stays open. */
export function forgetAssets(p: Project, keep: Project) {
  for (const [id, a] of Object.entries(p.assets)) if (a.kind !== 'font' && a.kind !== 'video' && !(id in keep.assets)) { images.delete(id); buffers.delete(id); mono.delete(id); pending.delete(id) }
}

const loaded = new Set<string>()
/** Fetches the font files for the letters in use. A canvas does not do that by itself. */
export async function loadFonts(p: Project) {
  const want = new Map<string, string>()
  for (const l of p.layers) {
    if (l.type !== 'text') continue
    const chars = [...new Set(l.text)].sort().join('')
    for (const name of new Set([l.font, ...Object.values(l.bits).flatMap((b) => b.font ?? [])])) {
      const font = fontOf({ ...l, font: name, size: 20 })
      if (!loaded.has(font + chars)) want.set(font + chars, font)
    }
  }
  if (!want.size) return
  await Promise.all([...want].map(async ([k, font]) => {
    // The fallback Korean font is a separate family, so it is asked for by name as well.
    await Promise.all([font, font.replace(/px .*/, 'px "Noto Sans KR"')].map((f) => document.fonts.load(f, k.slice(font.length)).catch(() => [])))
    loaded.add(k)
  }))
  clearLayouts()
  mediaChanged()
}
