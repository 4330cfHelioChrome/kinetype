import { describe, expect, it } from 'vitest'
import guide from '../public/guide.html?raw'
import actions from '../src/actions.ts?raw'
import camera from '../src/ui/CameraPane.tsx?raw'
import curve from '../src/ui/Curve.tsx?raw'
import fonts from '../src/ui/FontPicker.tsx?raw'
import inspector from '../src/ui/Inspector.tsx?raw'
import clip from '../src/ui/ClipProps.tsx?raw'
import { groupOf, helpOf, score, SETTINGS, TOPICS } from '../src/find'

const src = inspector + clip + camera, panel = src + curve + fonts + actions
const best = (q: string) => SETTINGS.map((s) => ({ s, v: score(q, s.label, s.words, s.help) * (s.needs ? 0.8 : 1) })).filter((x) => x.v).sort((a, b) => b.v - a.v)[0]?.s.label

describe('settings', () => {
  it('lists only what exists', () => {
    for (const s of SETTINGS) {
      expect(panel.includes(s.label), s.label).toBe(true)
      if (s.needs) expect(SETTINGS.some((x) => x.label === s.needs && x.section === s.section) || s.needs === 'Set the beat', `${s.label} needs ${s.needs}`).toBe(true)
    }
  })
  it('explains every field of the panels', () => {
    const labels = [...src.matchAll(/<(?:Num|Color|Check|Pick)[^>]*? label="([^"]+)"/g), ...src.matchAll(/(?:prop|num)\('\w+', '([^']+)'/g)].map((m) => m[1])
    expect(labels.length).toBeGreaterThan(100)
    expect(labels.filter((l) => !helpOf(l, ''))).toEqual([])
  })
  it('puts every section of a layer into a group', () => {
    expect(SETTINGS.filter((s) => ['text', 'shape', 'image', 'layer'].includes(s.owner) && !groupOf(s.section))).toEqual([])
  })
  it('tells fields of the same name apart', () => {
    expect(helpOf('Shift X', 'Shadow, blend and mask')).toContain('shadow')
    expect(helpOf('Scale', 'Out')).toBe('Size at the end. Custom motion.')
  })
  it('links to parts of the guide that exist', () => { expect(TOPICS.filter(([id]) => !guide.includes(`<h2 id="${id}"`))).toEqual([]) })
})
describe('search', () => {
  it('finds settings by other words and in Korean', () => {
    expect(best('kerning')).toBe('Letter spacing')
    expect(best('자간')).toBe('Letter spacing')
    expect(best('glow')).toBe('Shadow or glow')
    expect(best('그림자')).toBe('Shadow or glow')
    expect(best('mask')).toBe('Show only inside')
    expect(best('외곽선')).toMatch(/^Outline/)
    expect(best('opacity')).toBe('Opacity')
    expect(best('fps')).toBe('Frames per second')
    expect(best('배경색')).toBe('Color')
  })
  it('needs every word', () => { expect(best('line spacing')).toBe('Line height'); expect(best('zzz')).toBeUndefined(); expect(score('  ', 'Text')).toBe(0) })
})
