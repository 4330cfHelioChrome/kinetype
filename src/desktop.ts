export type FfFormat = 'mp4' | 'prores' | 'webm' | 'png'
export interface DesktopApi {
  /** Opens a save dialog. Returns the path, or null when cancelled. */
  pickFile(name: string, ext: string): Promise<string | null>
  pickFolder(): Promise<string | null>
  start(o: { format: FfFormat; width: number; height: number; fps: number; alpha: boolean; file: string | null; folder: string | null; name: string; wav: ArrayBuffer | null }): Promise<number>
  frame(id: number, rgba: ArrayBuffer): Promise<void>
  finish(id: number): Promise<string>
  cancel(id: number): Promise<void>
  reveal(path: string): Promise<void>
  /** Looks for a newer release. The desktop shell shows the result. */
  update(): Promise<void>
  onOpenFile(fn: (name: string, text: string) => void): void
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
