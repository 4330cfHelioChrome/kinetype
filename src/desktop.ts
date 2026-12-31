import type { Phrase } from './engine/listen'
export type FfFormat = 'mp4' | 'prores' | 'webm' | 'png'
export interface FolderLook { color?: string; icon?: string; /** PNG as a data URL. */ picture?: string }
/** A project or a folder in the library. `rel` is its path in the library, `in` the path of the folder that holds it. */
export interface Entry { rel: string; in: string; folder: boolean; name: string; time: number; size?: number; projects?: number; folders?: number; look?: FolderLook }
export interface Listing { path: string; name: string; rel: string; look: FolderLook; entries: Entry[]; missing: string | null }
/** A project file on the disk. `rel` is null when it is not in the library. */
export interface ProjectFile { file: string; name: string; rel: string | null }
export interface Moved { from: string; to: string | null }
/** The connection for AI programs. `command` and `args` are for those that start their tools themselves. */
export interface AiState { on: boolean; error: string | null; used: { name: string; time: number } | null; url: string; key: string; command: string; args: string[] }
/** `base` and `better` tell what is installed, `sizes` are megabytes. */
export interface ListenState { busy: { step: 'ask' | 'download' | 'unpack' | 'voice' | 'listen'; done: number } | null; base: boolean; better: boolean; sizes: { base: number; better: number } }
export interface DesktopApi {
  library(rel: string): Promise<Listing>
  librarySearch(rel: string, text: string): Promise<Entry[]>
  libraryFolders(): Promise<string[]>
  libraryProjects(rel: string): Promise<string[]>
  libraryChoose(): Promise<boolean>
  libraryMkdir(rel: string, name: string): Promise<string>
  libraryRename(rel: string, name: string): Promise<Moved>
  libraryCopy(rel: string): Promise<Moved>
  libraryMove(rel: string, into: string): Promise<Moved>
  /** To the recycle bin of the system. */
  libraryTrash(rel: string): Promise<Moved>
  libraryReveal(rel: string): Promise<void>
  /** An empty `rel` sets the look of folders without their own. `picture`: null removes it, undefined leaves it. */
  libraryLook(rel: string, look: FolderLook, picture?: string | null): Promise<void>
  libraryRead(rel: string): Promise<ProjectFile & { text: string }>
  libraryPicture(rel: string): Promise<string | null>
  libraryKeepPicture(rel: string, data: string): Promise<void>
  openProject(): Promise<(ProjectFile & { text: string }) | null>
  openDropped(file: File): Promise<ProjectFile & { text: string }>
  fileExists(file: string): Promise<boolean>
  saveProject(file: string, text: string, picture: string | null, videos: string[]): Promise<ProjectFile>
  /** Makes a new file in a folder of the library. Never overwrites one. */
  saveNew(rel: string, name: string, text: string, picture: string | null, videos: string[]): Promise<ProjectFile>
  saveProjectAs(rel: string, name: string, text: string, picture: string | null, videos: string[]): Promise<ProjectFile | null>
  /** Videos are files that the shell keeps (electron/videos.cjs). These give and take keys. */
  videoAdd(file: File): Promise<string>
  /** Makes a playable file out of another format. The old key is gone afterwards. */
  videoConvert(key: string): Promise<string>
  videoSize(key: string): Promise<number | null>
  /** Deletes all files but these. */
  videoClean(keys: string[]): Promise<void>
  askSave(name: string): Promise<'save' | 'drop' | 'cancel'>
  /** Opens a save dialog. Returns the path, or null when cancelled. */
  pickFile(name: string, ext: string): Promise<string | null>
  pickFolder(): Promise<string | null>
  start(o: { format: FfFormat; width: number; height: number; fps: number; alpha: boolean; file: string | null; folder: string | null; /** Folder inside `folder`, made when missing. */ sub?: string; name: string; wav: ArrayBuffer | null }): Promise<number>
  frame(id: number, rgba: ArrayBuffer): Promise<void>
  finish(id: number): Promise<string>
  cancel(id: number): Promise<void>
  reveal(path: string): Promise<void>
  /** Looks for a newer release. The desktop shell shows the result. */
  update(): Promise<void>
  aiState(): Promise<AiState>
  aiSwitch(on: boolean): Promise<AiState>
  /** The old key stops working. */
  aiNewKey(): Promise<AiState>
  /** Saves the file that Claude Desktop installs into the downloads and shows it. Returns its path. */
  aiBundle(): Promise<string>
  /** Reads a picture, sound or font for a running tool. A video is only copied, and `video` is its key. */
  aiFile(path: string, clips: boolean): Promise<{ name: string; type: string; data?: Uint8Array<ArrayBuffer>; video?: string }>
  /** Finds what is sung in the music and when. Asks the user first if something has to be fetched. */
  listen(channels: Float32Array[], rate: number, language: string): Promise<Phrase[]>
  listenState(): Promise<ListenState>
  listenGet(better: boolean): Promise<ListenState>
  listenStop(): Promise<void>
  listenRemove(): Promise<ListenState>
  /** A place for an export that no file has yet. Without `ext` a folder for pictures. */
  aiTarget(name: string, ext: string | null): Promise<{ file: string | null; folder: string | null; name: string }>
  /** Runs `fn` for every tool that an AI calls. What it throws goes to the AI as an answer. */
  onAi(fn: (name: string, args: Record<string, unknown>) => Promise<unknown>): void
  onOpenFile(fn: (file: ProjectFile & { text: string }) => void): void
}
declare global {
  interface Window {
    kinetypeDesktop?: DesktopApi
    queryLocalFonts?: () => Promise<{ family: string }[]>
  }
}
/** Present only in the desktop edition. */
export const desktop = window.kinetypeDesktop

export async function systemFonts(): Promise<string[]> {
  if (!desktop || !window.queryLocalFonts) return []
  try { return [...new Set((await window.queryLocalFonts()).map((f) => f.family))].sort((a, b) => a.localeCompare(b)) } catch { return [] }
}
