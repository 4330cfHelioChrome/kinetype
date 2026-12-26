import { useSyncExternalStore } from 'react'
import type { Style } from './engine/layers'

/** The user's own curves and styles. They belong to the person, not to a project, so they live in the browser. */
export interface SavedStyle { id: string; name: string; type: 'text' | 'shape' | 'image'; style: Style }
interface Library { curves: string[]; styles: SavedStyle[] }
const KEY = 'kinetype.library'

function read(): Library {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { curves: Array.isArray(v.curves) ? v.curves : [], styles: Array.isArray(v.styles) ? v.styles : [] } } catch { return { curves: [], styles: [] } }
}
let lib = read()
const subs = new Set<() => void>()
export const library = () => lib
export const useLibrary = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => lib)
export function saveLibrary(o: Partial<Library>) {
  lib = { ...lib, ...o }
  try { localStorage.setItem(KEY, JSON.stringify(lib)) } catch { /* private mode: kept until the page closes */ }
  subs.forEach((f) => f())
}
