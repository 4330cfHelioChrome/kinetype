import { describe, expect, it } from 'vitest'
import { detectBeats } from '../src/engine/beats'
import { fillTemplate, parseCsv, placeholders } from '../src/engine/csv'
import { bezier, easing } from '../src/engine/easing'
import { evalTrack, toggleKey, withProp } from '../src/engine/keyframes'
import { parseLyrics, timeCues } from '../src/engine/lyrics'
import { IN_OUT, makeAnim, progress, rank, specLength } from '../src/engine/presets'
import { emptyProject, makeText, parseProject, pruneAssets, TEMPLATES } from '../src/engine/project'

describe('easing', () => {
  it('keeps the shapes of version 0.1', () => {
    const at = (name: string) => easing(name)(0.5)
    expect(['linear', 'hold', 'easeIn', 'easeOut', 'easeInOut'].map(at)).toEqual([0.5, 0, 0.125, 0.875, 0.5])
    expect(at('expoOut')).toBeCloseTo(0.97, 2)
    expect(at('backOut')).toBeCloseTo(1.0877, 2)
  })
  it('solves a bezier', () => {
    expect(bezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 3)
    expect(bezier(0.42, 0, 0.58, 1)(0.5)).toBeCloseTo(0.5, 3)
    expect(easing('bezier(0.25,0.1,0.25,1)')(0.5)).toBeCloseTo(0.802, 2)
    expect(easing('nonsense')(0.4)).toBe(0.4)
  })
})

describe('keyframes', () => {
  const keys = [{ t: 1, v: 10, ease: 'linear' }, { t: 2, v: 20, ease: 'hold' }, { t: 3, v: 0, ease: 'linear' }]
  it('interpolates and clamps', () => {
    expect(evalTrack(keys, 0)).toBe(10)
    expect(evalTrack(keys, 1.5)).toBe(15)
    expect(evalTrack(keys, 2.9)).toBe(20)
    expect(evalTrack(keys, 9)).toBe(0)
  })
  it('edits the base value until a key exists, then writes keys', () => {
    let l = withProp(makeText('a'), 'x', 1, 5)
    expect(l.props.x).toBe(5)
    l = withProp(toggleKey(l, 'x', 0), 'x', 1, 50)
    expect(l.tracks.x).toHaveLength(2)
    l = toggleKey(toggleKey(l, 'x', 1), 'x', 0)
    expect(l.tracks.x).toBeUndefined()
    expect(l.props.x).toBe(5)
  })
})

describe('presets', () => {
  it('ends at rest, visible', () => {
    const c = { i: 1, n: 4, w: 10, h: 20, cx: 3, cy: 0, t: 1 }
    for (const p of IN_OUT) {
      const s = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, op: 1, blur: 0, reveal: 1, draw: 1, glyph: 0, ...p.fn(1, 1, c) }
      expect([s.dx, s.dy, s.rot, s.blur, s.glyph].map((v) => Math.abs(v)), p.id).toEqual([0, 0, 0, 0, 0])
      expect([s.sx, s.sy, s.op, s.reveal, s.draw], p.id).toEqual([1, 1, 1, 1, 1])
    }
  })
  it('staggers in and out', () => {
    const s = { ...makeAnim('fade'), duration: 1, stagger: 0.5 }
    expect(specLength(s, 3)).toBe(2)
    expect(progress(s, 'in', 2, 3, 1.5, 10, 1)).toBe(0.5)
    expect(progress(s, 'out', 0, 3, 8, 10, 1)).toBe(1)
    expect(progress(s, 'out', 2, 3, 10, 10, 1)).toBe(0)
  })
  it('gives every unit its own random rank', () => {
    expect([0, 1, 2, 3, 4].map((i) => rank('random', i, 5)).sort()).toEqual([0, 1, 2, 3, 4])
  })
})

describe('lyrics', () => {
  it('reads LRC with repeats, offset and end marks', () => {
    const c = parseLyrics('[ti:x]\n[offset:500]\n[00:01.50][00:10.50]Hey\n[00:03.00]you\n[00:05.00]\n')
    expect(c.map((x) => [x.text, x.start, x.end])).toEqual([['Hey', 1, 2.5], ['you', 2.5, 4.5], ['Hey', 10, null]])
  })
  it('reads SRT', () => {
    expect(parseLyrics('1\n00:00:01,000 --> 00:00:02,500\n<i>One</i>\ntwo\n\n2\n01:00:00,000 --> 01:00:01,000\nThree')).toEqual([
      { text: 'One\ntwo', start: 1, end: 2.5 }, { text: 'Three', start: 3600, end: 3601 }])
  })
  it('spreads plain lines evenly', () => {
    expect(timeCues(parseLyrics('a\n\nb'), 4)).toEqual([{ text: 'a', start: 0, end: 2 }, { text: 'b', start: 2, end: 4 }])
  })
})

it('finds the beats of a click track', () => {
  const rate = 44100, s = new Float32Array(rate * 4)
  for (let b = 0; b < 8; b++) for (let i = 0; i < 3000; i++) s[Math.round((0.25 + b * 0.5) * rate) + i] = Math.sin((i / rate) * 2 * Math.PI * 80) * Math.exp(-i / 900)
  const found = detectBeats(s, rate)
  expect(found).toHaveLength(8)
  found.forEach((t, i) => expect(Math.abs(t - (0.25 + i * 0.5))).toBeLessThan(0.03))
})

describe('csv', () => {
  it('handles quotes', () => expect(parseCsv('name,note\r\n"Kim, A","say ""hi""\nthere"\n')).toEqual([{ name: 'Kim, A', note: 'say "hi"\nthere' }]))
  it('fills placeholders', () => {
    const p = emptyProject({ layers: [makeText('Hi {{ name }} {{other}}')] })
    expect(placeholders(p)).toEqual(['name', 'other'])
    expect(fillTemplate(p, { name: 'Bo' }).layers[0]).toMatchObject({ text: 'Hi Bo {{other}}' })
  })
})

describe('project files', () => {
  it('round-trips every template', () => {
    for (const t of TEMPLATES) { const p = t.make(); expect(parseProject(JSON.stringify(p))).toEqual(p) }
  })
  it('rejects other files', () => {
    expect(() => parseProject('{}')).toThrow()
    expect(() => parseProject('nope')).toThrow()
  })
  it('drops unused assets but keeps fonts', () => {
    const a = (kind: 'image' | 'font') => ({ name: 'x', kind, data: '' })
    expect(Object.keys(pruneAssets(emptyProject({ assets: { i: a('image'), f: a('font') } })).assets)).toEqual(['f'])
  })
})
