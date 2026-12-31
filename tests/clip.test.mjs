import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import P from '../electron/pack.cjs'
import { changeAndFollow, cutLeft, cutRight, filterOf, fitCanvas, freezeAt, halves, LOOKS, removeAndClose, sourceAt, transition, usedPart, volumeAt, withCrop, withSpeed } from '../src/engine/clip'
import { END, ending, readEnding, videosOf } from '../src/engine/pack'
import { emptyProject, makeImage, makeText, makeVideo, parseProject, pruneAssets, uid } from '../src/engine/project'
import { stretch } from '../src/engine/stretch'
import { changeLayers, describeLayer } from '../src/engine/ai'

const clip = (o = {}) => makeVideo('a', 1920, 1080, 20, { start: 2, end: 6, trim: 5, row: 'r', ...o })
const asset = { name: 'a.mp4', kind: 'video', data: 'video:abcdefgh1234', size: 9, type: 'video/mp4', length: 20, w: 1920, h: 1080, sound: true }
const near = (a, b) => expect(a).toBeCloseTo(b, 6)

describe('cutting', () => {
  it('finds the moment of the file', () => {
    near(sourceAt(clip(), 1), 6)
    near(sourceAt(clip({ speed: 2 }), 1), 7)
    near(sourceAt(clip({ reverse: true }), 0), 9)
    near(sourceAt(clip({ reverse: true }), 4), 5)
    near(sourceAt(clip({ speed: 0 }), 3), 5)
    near(sourceAt(clip({ trim: 19 }), 3), 20)
  })
  for (const o of [{}, { speed: 2 }, { reverse: true }, { reverse: true, speed: 0.5 }]) it(`keeps every picture in place when edges move: ${JSON.stringify(o)}`, () => {
    const l = clip(o), at = (x, t) => sourceAt(x, t - x.start)
    for (const x of [cutLeft(l, 3), cutLeft(l, 1.5), cutRight(l, 5), cutRight(l, 6.5)]) near(at(x, 4), at(l, 4))
    const [a, b] = halves(l, 1.5), first = { ...l, ...a, end: 3.5 }, second = { ...l, ...b, start: 3.5 }
    near(at(first, 2.5), at(l, 2.5)); near(at(second, 5), at(l, 5))
  })
  it('does not leave the file', () => {
    near(cutRight(clip(), 99).end, 17)
    near(cutLeft(clip({ start: 10, end: 14, trim: 3 }), 0).start, 7)
    near(cutLeft(clip({ start: 10, end: 14, trim: 14, reverse: true }), 0).start, 8)
    expect(usedPart(clip({ speed: 9 })).to).toBe(20)
  })
  it('moves keyframes with an edge, of texts too', () => {
    const l = cutLeft(makeText('A', { start: 1, end: 5, tracks: { x: [{ t: 2, v: 1, ease: 'linear' }] } }), 2)
    expect(l.tracks.x[0].t).toBe(1)
  })
  it('changes the length with the speed and moves what follows', () => {
    const a = clip({ start: 0, end: 4, id: 'A' }), b = clip({ start: 4, end: 6, id: 'B' }), other = makeText('t', { start: 4, end: 5 })
    const p = changeAndFollow(emptyProject({ duration: 6, layers: [a, b, other] }), ['A'], (l) => withSpeed(l, 0.5))
    expect(p.layers.map((l) => [l.start, l.end])).toEqual([[0, 8], [8, 10], [4, 5]])
    expect(p.duration).toBe(10)
    near(usedPart(p.layers[0]).to, usedPart(a).to)
  })
  it('closes the gap of deleted clips', () => {
    const at = (id, start, end) => clip({ id, start, end }), p = emptyProject({ layers: [at('A', 0, 2), at('B', 2, 5), at('C', 5, 6), at('D', 6, 8)] })
    expect(removeAndClose(p, ['B']).layers.map((l) => [l.id, l.start, l.end])).toEqual([['A', 0, 2], ['C', 2, 3], ['D', 3, 5]])
    expect(removeAndClose(p, ['A', 'C']).layers.map((l) => [l.id, l.start, l.end])).toEqual([['B', 0, 3], ['D', 3, 5]])
  })
  it('holds a picture', () => {
    const p = emptyProject({ duration: 8, layers: [clip({ id: 'A' }), clip({ id: 'B', start: 6, end: 8 })] }), r = freezeAt(p, 'A', 3, 2, uid).project
    expect(r.layers.map((l) => [l.start, l.end, l.speed])).toEqual([[2, 3, 1], [3, 5, 0], [5, 8, 1], [8, 10, 1]])
    near(sourceAt(r.layers[1], 1), 6); near(sourceAt(r.layers[2], 0), 6)
  })
  it('lets the next clip come in over the end', () => {
    const p = transition(emptyProject({ layers: [clip({ id: 'A' }), clip({ id: 'B', start: 6, end: 8 }), clip({ id: 'C', start: 8, end: 9 })] }), 'A', 'fade', 0.5)
    expect(p.layers.map((l) => [l.id, l.start, l.end])).toEqual([['A', 2, 6], ['B', 5.5, 7.5], ['C', 7.5, 8.5]])
    expect([p.layers[0].fadeOut, p.layers[1].fadeIn, p.layers[1].in.duration]).toEqual([0.5, 0.5, 0.5])
    expect(transition(p, 'C', 'fade', 0.5)).toBeNull()
  })
})
describe('picture and sound', () => {
  it('fades and mutes', () => {
    const l = clip({ volume: 2, fadeIn: 1, fadeOut: 2 })
    near(volumeAt(l, 0.5), 1); near(volumeAt(l, 1.5), 2); near(volumeAt(l, 3), 1)
    expect(volumeAt({ ...l, muted: true }, 1.5)).toBe(0)
    near(volumeAt({ ...l, fadeIn: 0, tracks: { volume: [{ t: 0, v: 0, ease: 'linear' }, { t: 2, v: 1, ease: 'linear' }] } }, 1), 0.5)
  })
  it('stretches sound without changing its pitch', () => {
    const rate = 48000, tone = Float32Array.from({ length: rate * 2 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate))
    for (const speed of [0.5, 1.5, 2, 4]) {
      const [out] = stretch([tone], speed, rate), mid = out.subarray(rate * 0.1, out.length - rate * 0.1)
      expect(out.length).toBe(Math.round(tone.length / speed))
      let turns = 0, power = 0
      for (let i = 1; i < mid.length; i++) { if (mid[i - 1] < 0 && mid[i] >= 0) turns++; power += mid[i] ** 2 }
      expect(Math.abs((turns * rate) / mid.length - 440)).toBeLessThan(8)
      expect(Math.sqrt(power / mid.length)).toBeGreaterThan(0.6)
    }
  })
  it('crops without stretching', () => {
    const l = withCrop(clip(), { l: 0.25 })
    expect([l.w, l.h, l.crop.l]).toEqual([1440, 1080, 0.25])
    const back = withCrop(l, { l: 0 })
    expect([back.w, back.crop]).toEqual([1920, null])
    expect(withCrop(l, { r: 0.9 }).crop.r).toBeCloseTo(0.7)
  })
  it('fills and fits', () => {
    const p = emptyProject({ width: 1080, height: 1920 })
    expect(fitCanvas(p, clip(), 'fit')).toMatchObject({ w: 1080, h: 608 })
    expect(fitCanvas(p, clip(), 'fill')).toMatchObject({ w: 3413, h: 1920 })
  })
  it('writes looks as filters', () => {
    expect(filterOf(null)).toBe('')
    expect(filterOf(LOOKS.find((l) => l.id === 'mono').adjust)).toBe('contrast(1.15) saturate(0)')
  })
})
describe('projects with videos', () => {
  const p = emptyProject({ layers: [makeVideo('v', 100, 50, 20, { id: 'V' }), makeImage('i', 1, 1)], assets: { v: asset, w: { ...asset, name: 'same' }, i: { name: 'i', kind: 'image', data: 'data:' }, unused: { ...asset, data: 'video:zzzzzzzzzz' } } })
  it('reads what it writes and fills what is missing', () => {
    const back = parseProject(JSON.stringify(p))
    expect(back.layers).toEqual(p.layers)
    const { speed: _s, volume: _v, crop: _c, ...old } = p.layers[0]
    expect(parseProject(JSON.stringify({ ...p, layers: [old] })).layers[0]).toMatchObject({ speed: 1, volume: 1, crop: null })
    expect(() => parseProject(JSON.stringify({ ...p, assets: { v: { ...asset, data: 'video:../../x' } } }))).toThrow()
  })
  it('keeps only videos that are used', () => { expect(Object.keys(pruneAssets(p).assets)).toEqual(['v', 'i']); expect(videosOf(p).length).toBe(2) })
  it('puts videos behind the text and finds them again, the same way in browser and program', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kt-')), video = join(dir, 'v'), file = join(dir, 'p.kinetype'), text = JSON.stringify({ ...pruneAssets(p), name: '한글' })
    writeFileSync(video, 'VIDEODATA')
    await P.write(file, text, [video])
    const raw = readFileSync(file), size = readEnding(new Uint8Array(raw.subarray(-END)))
    expect(raw.subarray(0, size).toString()).toBe(text)
    expect(Buffer.from(ending(size))).toEqual(raw.subarray(-END))
    const store = (key) => join(dir, 'store', key.slice(6))
    expect(await P.read(file, store)).toBe(text)
    expect(readFileSync(store(asset.data), 'utf8')).toBe('VIDEODATA')
    writeFileSync(file, Buffer.concat([raw.subarray(0, size + 4), raw.subarray(-END)]))
    await expect(P.read(file, (k) => store(k) + 'x')).rejects.toThrow('not complete')
    await P.write(file, '{"a":1}')
    expect(await P.read(file, store)).toBe('{"a":1}')
  })
})
describe('videos for an AI', () => {
  const p = emptyProject({ assets: { v: asset } })
  it('adds, cuts and describes clips', () => {
    const o = changeLayers(p, [{ type: 'video', asset: 'v', trim: 12, speed: 2 }, { asset: 'v', start: 4, end: 5, adjust: 'warm', keyframes: { volume: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }])
    expect(o.project.layers[0]).toMatchObject({ type: 'video', start: 0, end: 4, w: 1920, h: 1080 })
    expect(o.project.layers[1].adjust.sepia).toBeGreaterThan(0)
    expect(describeLayer(o.project, o.project.layers[0])).toMatchObject({ trim: 12, speed: 2, length: 20 })
    const slow = changeLayers(o.project, [{ id: o.ids[0], speed: 1 }])
    expect(slow.project.layers[0].end).toBe(8)
  })
  it('explains what is wrong', () => {
    expect(() => changeLayers(p, [{ type: 'video', asset: 'x' }])).toThrow('add_files')
    expect(() => changeLayers(p, [{ type: 'text', text: 'a', speed: 2 }])).toThrow('no "speed"')
    expect(changeLayers(p, [{ asset: 'v', end: 50 }]).notes[0]).toContain('ends at 20')
  })
})
