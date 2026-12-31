import type { Asset, Project } from './types'

/**
 * A project with videos is a file with three parts: the project as text, the videos one after the other as they are, and 24 bytes that tell
 * where the text ends. Everything else is embedded in the text. electron/pack.cjs does the same for files on the disk.
 */
export const END = 24
const MARK = 'KINETYPE-VIDEOS1'
export function ending(textBytes: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(END)
  out.set(new TextEncoder().encode(MARK))
  new DataView(out.buffer).setBigUint64(16, BigInt(textBytes))
  return out
}
/** Length of the text, or null for a project without videos. */
export function readEnding(last: Uint8Array): number | null {
  if (last.length !== END || new TextDecoder().decode(last.subarray(0, 16)) !== MARK) return null
  return Number(new DataView(last.buffer, last.byteOffset).getBigUint64(16))
}
export const isVideoKey = (v: unknown): v is string => typeof v === 'string' && /^video:[a-z0-9-]{8,40}$/.test(v)
/** The videos of a project in the order in which the file holds them. A video that several layers or files share is there once. */
export function videosOf(p: Pick<Project, 'assets'>): { key: string; size: number; type: string }[] {
  const seen = new Map<string, { key: string; size: number; type: string }>()
  for (const a of Object.values(p.assets) as Asset[]) if (a.kind === 'video' && isVideoKey(a.data) && !seen.has(a.data)) seen.set(a.data, { key: a.data, size: a.size ?? 0, type: a.type ?? '' })
  return [...seen.values()]
}
