import { useSyncExternalStore } from 'react'
import { didStep } from './steps'
import { fail, say } from './actions'
import { dbGet, dbPut } from './db'
import { desktop, type Moved, type ProjectFile } from './desktop'
import { peekTime } from './engine/peek'
import { parseProject, pruneAssets } from './engine/project'
import type { Project } from './engine/types'
import { download, encodePng, fileName } from './export/web'
import { END, ending, readEnding, videosOf } from './engine/pack'
import { forgetAssets, readDataUrl } from './media'
import { blobsOf, cleanVideos, holdVideos, takeVideos } from './video'
import { pause, seek } from './player'
import { load, project, select, serialize, subscribe, update } from './store'

// Which file on the disk belongs to the open project. Only the desktop edition knows; a browser saves by downloading.
let file: ProjectFile | null = null
/** The project as it is in its file. Projects are never changed in place, so comparing them is enough. Null: not in any file. */
let saved: Project | null = null
/** The folder of the library that was looked at last. New projects are saved there. */
let folder = localStorage.getItem('kinetype.folder') ?? ''
export const currentFolder = () => folder
export const setFolder = (rel: string) => { folder = rel; try { localStorage.setItem('kinetype.folder', rel) } catch { /* only a convenience */ } }

const subs = new Set<() => void>()
const changed = () => subs.forEach((f) => f())
const listen = (f: () => void) => { subs.add(f); const off = subscribe(f); return () => { subs.delete(f); off() } }
export const useFile = () => useSyncExternalStore(listen, () => file)
const isDirty = () => project() !== saved
/** Whether there is something that is not in the file yet. Always false in a browser. */
export const useDirty = () => useSyncExternalStore(listen, () => !!desktop && isDirty())
function belongs(to: ProjectFile | null, same = true) { file = to; saved = same ? project() : null; changed() }

/** The file name at the time of saving goes into the file. When it differs later, the file was renamed or copied, and the project takes its name. */
const mark = (text: string, name: string) => `{"savedAs":${JSON.stringify(name)},${text.slice(1)}`
function nameFor(p: Project, text: string, f: ProjectFile) {
  const m = /^\{"savedAs":("(?:[^"\\]|\\.)*"),/.exec(text)
  return fileName(p.name) === f.name || (m && JSON.parse(m[1]) === f.name) ? p.name : f.name
}

/** Small picture of a project for the library. */
export async function drawPicture(p: Project): Promise<string | null> {
  // Music is not needed for a picture, and decoding it takes long.
  const silent = { ...p, audio: null, assets: Object.fromEntries(Object.entries(p.assets).filter(([, a]) => a.kind !== 'audio')) }
  try { return await readDataUrl(await encodePng(silent, peekTime(p), 240)) } catch { return null }
}

const keysIn = (p: Project) => videosOf(pruneAssets(p)).map((v) => v.key)
let saving: Promise<boolean> | null = null
/** Resolves to true when the project is in its file. */
function store(as: string, put: (text: string, picture: string | null, videos: string[]) => Promise<ProjectFile | null>): Promise<boolean> {
  // A second Ctrl+S while the first is still writing would make a second file.
  return saving ??= (async () => {
    const p = project(), text = mark(serialize(), as), to = await put(text, await drawPicture(p), keysIn(p))
    if (!to) return false
    file = to
    saved = p
    // Another name was chosen in the dialog, or a number was added because the name was taken.
    if (to.name !== as && fileName(p.name) !== to.name) { const clean = !isDirty(); update((q) => ({ ...q, name: to.name })); if (clean) saved = project() }
    changed()
    say(to.rel === null ? `Saved to ${to.file}` : `Saved in the library: ${to.rel.replace(/\.kinetype$/i, '')}`)
    await autosave().catch(() => { /* the file is what counts */ })
    return true
  })().catch((e) => { fail(e); return false }).finally(() => { saving = null })
}
/** To the file of the project. A new project becomes a file in the library. */
export async function save(): Promise<boolean> {
  if (!desktop) {
    try {
      const text = new Blob([serialize()]), videos = blobsOf(pruneAssets(project()))
      download(new Blob(videos.length ? [text, ...videos, ending(text.size)] : [text], { type: videos.length ? 'application/octet-stream' : 'application/json' }), `${fileName(project().name)}.kinetype`)
    } catch (e) { fail(e); return false }
    say('Project saved. The file contains its images, videos, music and fonts.')
    return true
  }
  const to = file?.file
  return to ? store(file!.name, (text, pic, videos) => desktop!.saveProject(to, text, pic, videos)) : saveHere(folder)
}
export const saveAs = () => store('', (text, pic, videos) => desktop!.saveProjectAs(folder, fileName(project().name), text, pic, videos))
/** Puts the open project into a folder of the library as a new file, and goes on with that file. */
export const saveHere = (rel: string) => store(fileName(project().name), (text, pic, videos) => desktop!.saveNew(rel, fileName(project().name), text, pic, videos))

/** Asks before the open project is replaced. Resolves to false when it has to stay. */
async function leave(): Promise<boolean> {
  if (!desktop || !isDirty() || (!file && !project().layers.length && !project().audio)) return true
  const r = await desktop.askSave(project().name)
  return r === 'drop' || (r === 'save' && (await save()))
}

function show(p: Project, from: ProjectFile | null, name = p.name) {
  pause()
  load({ ...p, name })
  belongs(from)
  seek(0)
  say(`${project().name} opened.`)
}
async function openStored(f: ProjectFile & { text: string }): Promise<boolean> {
  const p = parseProject(f.text)
  if (!(await leave())) return false
  show(p, { file: f.file, name: f.name, rel: f.rel }, nameFor(p, f.text, f))
  return true
}
export const openGiven = (f: ProjectFile & { text: string }) => void openStored(f).catch(fail)
export const openFromLibrary = async (rel: string) => openStored(await desktop!.libraryRead(rel))
export async function openFromDisk() { try { const f = await desktop!.openProject(); if (f) await openStored(f) } catch (e) { fail(e) } }
export async function openFile(f: File) { if (desktop) await openStored(await desktop.openDropped(f)); else {
  const at = f.size > END ? readEnding(new Uint8Array(await f.slice(-END).arrayBuffer())) : null
  const p = parseProject(await (at === null ? f : f.slice(0, at)).text())
  if (at !== null) await takeVideos(p, f, at)
  show(p, null)
} }

/** Starts a new project or a template. Resolves to false when the open project stays. In a browser, Undo brings the old project back; the program asks and starts a new file. */
export async function replaceProject(make: () => Project, at: number, text: string): Promise<boolean> {
  didStep('start')
  if (!(await leave())) return false
  pause()
  if (desktop) { load(make()); belongs(null) } else { update(make); select([]) }
  seek(at)
  say(text)
  return true
}

/** Follows the open file when it, or a folder around it, was moved, renamed or deleted in the library. */
export function follow({ from, to }: Moved, root: string) {
  if (!file) return
  const rest = file.file.slice(from.length)
  if (!file.file.startsWith(from) || (rest && !/^[\\/]/.test(rest))) return
  if (to === null) { belongs(null, false); void autosave().catch(() => {}); return }
  const next = to + rest, name = next.split(/[\\/]/).at(-1)!.replace(/\.kinetype$/i, ''), clean = !isDirty()
  if (name !== project().name && !rest) update((p) => ({ ...p, name }))
  file = { file: next, name, rel: next.slice(root.length + 1).replaceAll('\\', '/') }
  if (clean) saved = project()
  changed()
  void autosave().catch(() => { /* the next change tries again */ })
}

/** Draws the missing pictures of the library one after the other. */
let line: Promise<unknown> = Promise.resolve()
export function libraryPicture(rel: string, size: number, wanted: () => boolean): Promise<string | null> {
  const job = line.then(async () => {
    if (!wanted()) return null
    const kept = await desktop!.libraryPicture(rel)
    // Reading a very large project only for a picture would hold up everything else. It gets one when it is saved.
    if (kept || size > 80e6) return kept
    const p = parseProject((await desktop!.libraryRead(rel)).text), data = await drawPicture(p)
    forgetAssets(p, project())
    if (data) await desktop!.libraryKeepPicture(rel, data)
    return data
  }).catch(() => null)
  line = job
  return job
}

// The last project is kept in the browser together with its file, so a reload loses nothing.
interface Last { text: string; file: string | null; dirty: boolean }
export const autosave = async () => { await holdVideos(project()); await dbPut('last', { text: serialize(), file: file?.file ?? null, dirty: isDirty() } satisfies Last) }
export async function restore(): Promise<boolean> {
  try {
    const last = await dbGet<Last | string>('last')
    if (!last) return false
    // Up to version 0.8 only the text was kept.
    const { text, file: from, dirty } = typeof last === 'string' ? { text: last, file: null, dirty: true } : last
    const p = parseProject(text)
    await cleanVideos(p).catch(() => { /* only room on the disk */ })
    if (!p.layers.length && !p.audio) return false
    load(p)
    const there = desktop && from ? await desktop.fileExists(from) : null
    belongs(there && from ? { file: from, name: from.split(/[\\/]/).at(-1)!.replace(/\.kinetype$/i, ''), rel: null } : null, there !== false && !dirty)
    return true
  } catch { return false }
}
/** The first project of a new user is an example, so there is nothing to save yet. */
export const startWith = (p: Project) => { load(p); belongs(null) }
