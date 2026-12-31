import { useSyncExternalStore } from 'react'
import { dbGet, dbPut } from './db'
import type { Style } from './engine/layers'
import type { Project, Unit } from './engine/types'

/** The workspace: the user's own code, styles, curves and fonts. It belongs to the person, not to a project, so it lives in the browser. */
export interface SavedStyle { id: string; name: string; type: 'text' | 'shape' | 'image' | 'video'; style: Style }
export interface SavedCode { id: string; name: string; unit: Unit; source: string; values: Record<string, number> }
export interface SavedFont { id: string; name: string; data: string }
export interface Library { curves: string[]; styles: SavedStyle[]; codes: SavedCode[]; fonts: SavedFont[] }
const KEY = 'kinetype.library'

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const list = <T,>(v: unknown, ok: (x: Record<string, unknown>) => boolean) => (Array.isArray(v) ? v.filter((x) => obj(x) && typeof x.id === 'string' && typeof x.name === 'string' && ok(x)) : []) as T[]
/** Takes what is usable from stored or imported data. */
export function cleanLibrary(v: unknown): Library {
  const o = obj(v) ? v : {}
  return {
    curves: Array.isArray(o.curves) ? o.curves.filter((c) => typeof c === 'string') : [],
    styles: list(o.styles, (x) => obj(x.style) && ['text', 'shape', 'image', 'video'].includes(x.type as string)),
    codes: list<SavedCode>(o.codes, (x) => typeof x.source === 'string' && ['char', 'word', 'line', 'layer'].includes(x.unit as string)).map((c) => ({ ...c, values: obj(c.values) ? c.values : {} })),
    fonts: list(o.fonts, (x) => typeof x.data === 'string' && x.data.startsWith('data:')),
  }
}

function read(): Library {
  try { return { ...cleanLibrary(JSON.parse(localStorage.getItem(KEY) ?? '{}')), fonts: [] } } catch { return cleanLibrary({}) }
}
let lib = read()
const subs = new Set<() => void>()
export const library = () => lib
export const useLibrary = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => lib)
const emit = () => subs.forEach((f) => f())
/** Keeps the change. Resolves to false when the browser has no room for it; then it lasts until the page closes. */
export async function saveLibrary(o: Partial<Library>): Promise<boolean> {
  lib = { ...lib, ...o }
  emit()
  try {
    const { fonts, ...rest } = lib
    localStorage.setItem(KEY, JSON.stringify(rest))
    if (o.fonts) await dbPut('fonts', fonts)
    return true
  } catch { return false }
}
/** Fonts are too large for localStorage, so they arrive a moment later than the rest. */
export async function loadLibraryFonts() {
  try { const { fonts } = cleanLibrary({ fonts: await dbGet('fonts') }); lib = { ...lib, fonts: [...fonts, ...lib.fonts.filter((f) => !fonts.some((x) => x.id === f.id))] }; emit() } catch { /* private mode */ }
  return lib.fonts
}

/** Puts the workspace fonts that the project uses into it, so its file also works on other computers. */
export function embedFonts(p: Project): Project {
  const has = new Set(Object.values(p.assets).filter((a) => a.kind === 'font').map((a) => a.name)), used = new Set(p.layers.flatMap((l) => (l.type === 'text' ? [l.font, ...Object.values(l.bits).flatMap((b) => b.font ?? [])] : [])))
  const add = lib.fonts.filter((f) => used.has(f.name) && !has.has(f.name))
  return add.length ? { ...p, assets: { ...p.assets, ...Object.fromEntries(add.map((f) => [f.id, { name: f.name, kind: 'font' as const, data: f.data }])) } } : p
}
