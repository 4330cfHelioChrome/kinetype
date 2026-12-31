import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { halve, loudness, placeLines, sounds } from '../src/engine/listen'

const require = createRequire(import.meta.url), { phrases, inPieces, untar } = require('../electron/listen/audio.cjs'), { MODELS, missing } = require('../electron/listen/models.cjs')
/** Words with their times, as they are heard. */
const phrase = (start, end, text, better = null, language = 'en') => { const w = text.split(' '); return { start, end, language, text, better, tokens: w.map((s, i) => [(i ? ' ' : '') + s, start + 0.1 + ((end - start - 0.1) * i) / w.length]) } }
const SONG = [phrase(4, 6, 'time stand still when im with you'), phrase(10, 12, 'and nobody nos the way'), phrase(20, 22, 'time stands still when i with you'), phrase(30, 31, '조 금만 생각 을', null, 'ko')]

describe('placing lyrics', () => {
  it('finds the lines although words were misheard', () => {
    const r = placeLines(['Time stands still when I’m with you', 'And nobody knows the way', 'Time stands still when I’m with you', '조금만 생각을'], SONG)
    expect(r.map((l) => l.start)).toEqual([4, 10, 20, 30])
    expect(r.map((l) => l.end)).toEqual([6, 12, 22, 31])
    expect(Math.min(...r.map((l) => l.sure))).toBeGreaterThan(0.75)
    const still = r[0].words[2]
    expect(still.text).toBe('still')
    expect(still.start).toBeCloseTo(4.1 + (1.9 * 2) / 7, 1)
  })
  it('splits a phrase into the lines that are given', () => {
    const r = placeLines(['Time stands still', 'when I’m with you'], SONG.slice(0, 1))
    expect(r[1].start).toBeCloseTo(4.1 + (1.9 * 3) / 7, 1)
    expect(r[0].end).toBeLessThanOrEqual(r[1].start)
  })
  it('puts what was not heard between its neighbours, and marks it', () => {
    const r = placeLines(['Time stands still when I’m with you', 'xylophone jukebox', 'And nobody knows the way'], SONG.slice(0, 2))
    expect(r[1]).toMatchObject({ sure: 0, start: 6, end: 10 })
    expect(r[2].start).toBe(10)
    expect(placeLines(['a b', 'c'], []).every((l) => l.sure === 0 && l.end > l.start)).toBe(true)
  })
  it('always goes forward', () => {
    const r = placeLines(['you with me', 'time', 'way the knows', 'still', '생각', 'time stands'], SONG)
    for (const [i, l] of r.entries()) { expect(l.end).toBeGreaterThan(l.start); if (i) expect(l.start).toBeGreaterThanOrEqual(r[i - 1].start); for (const w of l.words) expect(w.start).toBeLessThanOrEqual(w.end) }
  })
  it('uses the second hearing when the first one makes no sense', () => {
    const r = placeLines(['Bésame mucho'], [phrase(3, 5, 'bay some a moo cho', 'Bésame mucho', 'es')])
    expect(r[0]).toMatchObject({ start: 3, end: 5 })
  })
  it('compares sounds, not signs', () => {
    expect(sounds('É’s 한!').join('')).toBe('es한'.normalize('NFD'))
    expect(halve('one two three four')).toBe('one two\nthree four')
    expect(halve('word')).toBe('word')
    expect(loudness(Float32Array.from({ length: 30 }, (_, i) => (i < 10 ? 0 : i < 20 ? 0.5 : 1)), 10)).toBe('059')
  })
})

describe('the sound', () => {
  const rate = 1000, sound = (s, spots) => Float32Array.from({ length: s * rate }, (_, i) => (spots.some(([a, b]) => i >= a * rate && i < b * rate) ? Math.sin(i) * 0.5 : 0.001))
  it('is cut at silence', () => {
    const r = phrases(sound(10, [[1, 2], [2.2, 3], [5, 6], [8, 8.1]]), rate)
    expect(r).toHaveLength(2)
    expect(r[0][0]).toBeCloseTo(1, 1); expect(r[0][1]).toBeCloseTo(3, 1); expect(r[1][0]).toBeCloseTo(5, 1)
    expect(phrases(new Float32Array(5000), rate)).toEqual([])
    const long = phrases(sound(40, [[0, 40]]), rate)
    expect(Math.max(...long.map(([a, b]) => b - a))).toBeLessThanOrEqual(14)
  })
  it('is the same after it was worked on in pieces', async () => {
    const x = Float32Array.from({ length: 47300 }, (_, i) => Math.sin(i / 50)), y = await inPieces([x, x], rate, (cs) => cs)
    expect(Math.max(...x.map((v, i) => Math.abs(v - y[i])))).toBeLessThan(1e-5)
  })
})

describe('the download', () => {
  it('reads the wanted files out of an archive, however it is cut', async () => {
    const entry = (name, data, type = '0') => { const h = Buffer.alloc(512); h.write(name); h.write(data.length.toString(8).padStart(11, '0'), 124); h.write(type, 156); return Buffer.concat([h, data, Buffer.alloc((512 - data.length % 512) % 512)]) }
    const big = Buffer.from(Array.from({ length: 1500 }, (_, i) => i % 256)), tar = Buffer.concat([entry('m/', Buffer.alloc(0), '5'), entry('m/skip.txt', Buffer.from('no')), entry('m/a.onnx', big), entry('m/b.txt', Buffer.from('hello')), Buffer.alloc(1024)])
    for (const step of [1, 511, 700, 9999]) {
      const got = {}, take = untar((n) => (n === 'skip.txt' ? null : (got[n] = [], { write: (d) => { got[n].push(Buffer.from(d)) }, end: () => {} })))
      for (let i = 0; i < tar.length; i += step) await take(tar.subarray(i, i + step))
      expect(Buffer.concat(got['a.onnx']).equals(big)).toBe(true)
      expect(Buffer.concat(got['b.txt']).toString()).toBe('hello')
      expect(Object.keys(got)).toEqual(['a.onnx', 'b.txt'])
    }
  })
  it('is checked', () => {
    for (const m of Object.values(MODELS)) { expect(m.url).toMatch(/^https:\/\/github\.com\//); expect(m.sha).toMatch(/^[0-9a-f]{64}$/) }
    expect(missing('/nowhere', false)).toEqual(['vocals', 'voice'])
  })
})
