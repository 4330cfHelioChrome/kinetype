export const REPO = '4330cfHelioChrome/kinetype'
export type System = 'win' | 'mac' | 'linux'
export interface File { name: string; url: string; size: number; version: string; date: string }

const kindOf = (name: string): System | null => (/\.exe$/i.test(name) ? 'win' : /\.dmg$/i.test(name) ? 'mac' : /\.AppImage$/i.test(name) ? 'linux' : null)
/** Only files from the releases of this project are linked. */
const trusted = (u: unknown): u is string => { try { const x = new URL(String(u)); return x.origin === 'https://github.com' && x.pathname.startsWith(`/${REPO}/releases/download/`) } catch { return false } }
const parts = (v: string) => v.split('.').map(Number)
export const compare = (a: string, b: string) => { const x = parts(a), y = parts(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] }

/** The newest file for each system. The macOS file can come later than the others, so it may belong to an older version. */
export function newestFiles(releases: unknown): { version: string; date: string; files: Partial<Record<System, File>> } | null {
  const list = (Array.isArray(releases) ? releases : []).filter((r) => r && !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name)).sort((a, b) => compare(b.tag_name.slice(1), a.tag_name.slice(1)))
  if (!list.length) return null
  const files: Partial<Record<System, File>> = {}
  for (const r of list) for (const a of Array.isArray(r.assets) ? r.assets : []) {
    const kind = kindOf(String(a?.name ?? ''))
    if (kind && !files[kind] && trusted(a.browser_download_url)) files[kind] = { name: a.name, url: a.browser_download_url, size: Number(a.size) || 0, version: r.tag_name.slice(1), date: String(r.published_at ?? '').slice(0, 10) }
  }
  return { version: list[0].tag_name.slice(1), date: String(list[0].published_at ?? '').slice(0, 10), files }
}

/** The system of the visitor, from the user agent. An iPad calls itself a Mac, but has a touch screen. */
export function systemOf(ua: string, touch = 0): System | 'mobile' | null {
  if (/Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'mobile'
  return /Windows/i.test(ua) ? 'win' : /Mac/i.test(ua) ? 'mac' : /Linux|X11/i.test(ua) && !/CrOS/.test(ua) ? 'linux' : null
}
