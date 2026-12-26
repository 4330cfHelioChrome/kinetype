import { describe, expect, it } from 'vitest'
import { newestFiles, systemOf } from '../src/releases'

const base = 'https://github.com/4330cfHelioChrome/kinetype/releases/download/'
const rel = (v: string, names: string[], more = {}) => ({ tag_name: `v${v}`, published_at: '2026-12-26T02:00:00Z', draft: false, prerelease: false, assets: names.map((name) => ({ name, size: 1, browser_download_url: `${base}v${v}/${name}` })), ...more })
describe('download page', () => {
  it('takes the newest file of each system, also from an older version', () => {
    const r = newestFiles([rel('0.9.0', ['a.exe', 'a.dmg', 'a.AppImage']), rel('0.10.0', ['b.exe', 'b.exe.blockmap', 'latest.yml', 'b.AppImage'])])!
    expect([r.version, r.date]).toEqual(['0.10.0', '2026-12-26'])
    expect([r.files.win?.name, r.files.linux?.name, r.files.mac?.name, r.files.mac?.version]).toEqual(['b.exe', 'b.AppImage', 'a.dmg', '0.9.0'])
  })
  it('skips drafts and links that lead elsewhere', () => {
    const bad = rel('2.0.0', ['x.exe'])
    bad.assets[0].browser_download_url = 'https://github.com/other/kinetype/releases/download/v2.0.0/x.exe'
    expect(newestFiles([bad, rel('3.0.0', ['y.exe'], { draft: true }), rel('1.0.0', ['z.exe'])])!.files.win?.name).toBe('z.exe')
    expect(newestFiles([])).toBeNull()
    expect(newestFiles({ message: 'rate limit' })).toBeNull()
  })
  it('knows the system', () => {
    expect(systemOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('win')
    expect(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('mac')
    expect(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('mobile')
    expect(systemOf('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux')
    expect(systemOf('Mozilla/5.0 (Linux; Android 14; Pixel 5)')).toBe('mobile')
    expect(systemOf('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)')).toBeNull()
  })
})
