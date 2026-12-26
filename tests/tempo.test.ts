import { describe, expect, it } from 'vitest'
import { emptyProject, parseProject } from '../src/engine/project'
import { addPart, barLength, beatsOf, before, editPart, estimateTempo, firstBars, hitsIn, makeTempo, nearest, next, PART, RHYTHMS, spread, stepsIn, tapTempo, timeOfBar } from '../src/engine/tempo'

const near = (a: number[], b: number[]) => { expect(a).toHaveLength(b.length); a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5)) }
describe('beat', () => {
  it('counts beats, eighths and triplets', () => {
    near(hitsIn(makeTempo(), 2), [0, 0.5, 1, 1.5, 2])
    near(hitsIn(makeTempo({ beats: 7, unit: 8, div: 0 }), 4), [0, 1.75, 3.5])
    near(hitsIn(makeTempo({ div: 3 }), 0.5), [0, 1 / 6, 1 / 3, 0.5])
  })
  it('starts at the first beat of the music', () => near(hitsIn(makeTempo({ at: 0.3 }), 1), [0.3, 0.8]))
  it('swings every second step', () => near(hitsIn(makeTempo({ div: 2, swing: 1 }), 1), [0, 0.375, 0.5, 0.875, 1]))
  it('uses only the steps of the rhythm', () => {
    near(hitsIn(makeTempo({ hits: '0101' }), 4), [0.5, 1.5, 2.5, 3.5])
    expect(spread(3, 8)).toBe('10010010')
    const p = { ...PART, div: 2 }, of = (id: string, q = p) => RHYTHMS.find((r) => r.id === id)!.hits(q)
    expect(of('off')).toBe('01010101')
    expect(of('back')).toBe('00100010')
    expect(of('tresillo')).toBe('10010010')
    expect(of('one', { ...PART, div: 0 })).toBe('1')
  })
  it('finds neighbours', () => {
    const l = [0, 1, 2]
    expect([nearest(l, 1.4), nearest(l, 9), nearest(l, -1), nearest([], 1)]).toEqual([1, 2, 0, null])
    expect([before(l, 1), before(l, 0.9), next(l, 1), next(l, 2)]).toEqual([1, 0, 2, null])
  })
})
describe('changes in the middle', () => {
  const two = editPart(addPart(makeTempo(), 4.1).tempo, 1, { bpm: 60, beats: 3 })
  it('starts a new part on a beat and leaves the bars before alone', () => {
    expect(two.parts.map((p) => p.at)).toEqual([0, 4])
    expect(firstBars(two.parts)).toEqual([1, 3])
    near(hitsIn(two, 7), [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7])
    expect(stepsIn(two, 7).filter((s) => s.level === 0).map((s) => s.bar)).toEqual([1, 2, 3, 4])
  })
  it('keeps later parts on their bar when the tempo before them changes', () => {
    const t = editPart(two, 0, { bpm: 60 })
    expect(t.parts[1].at).toBeCloseTo(8)
    expect(firstBars(t.parts)).toEqual([1, 3])
    expect(editPart(two, 0, { at: 1 }).parts[1].at).toBeCloseTo(5)
  })
  it('moves a part to a bar', () => {
    const t = editPart(two, 1, { at: timeOfBar(two, 1, 6) })
    expect(t.parts[1].at).toBeCloseTo(10)
    expect(firstBars(t.parts)[1]).toBe(6)
  })
  it('does not start two parts in one place', () => expect(addPart(two, 4)).toEqual({ tempo: two, index: 1 }))
  it('drops a rhythm that no longer fits the bar', () => expect(editPart(makeTempo({ hits: '1010' }), 0, { beats: 3 }).parts[0].hits).toBeNull())
})
describe('tempo from sound and taps', () => {
  it('finds tempo and first beat in uneven onsets', () => {
    const times = Array.from({ length: 80 }, (_, i) => 0.21 + (i * 60) / 128 + (((i * 7) % 5) - 2) * 0.004).filter((_, i) => i % 9 !== 4)
    const e = estimateTempo(times)!
    expect(e.bpm).toBe(128)
    expect(e.at).toBeCloseTo(0.21, 2)
    expect(estimateTempo([1, 2])).toBeNull()
  })
  it('averages taps', () => { expect(tapTempo([0, 0.5])).toBeNull(); expect(tapTempo([0, 0.49, 1.01, 1.5])).toBe(120) })
})
describe('files and followers', () => {
  it('keeps the beat and repairs it', () => {
    const p = emptyProject({ tempo: makeTempo({ bpm: 93.5, hits: '1010' }) })
    expect(parseProject(JSON.stringify(p)).tempo).toEqual(p.tempo)
    const bad = parseProject(JSON.stringify({ ...p, tempo: { parts: [{ bpm: 0, beats: 1e9, unit: 5, div: 99 }] } })).tempo!.parts[0]
    expect([bad.bpm, bad.beats, bad.unit, bad.div]).toEqual([20, 32, 4, 8])
    expect(barLength(bad)).toBeGreaterThan(0)
    expect(parseProject(JSON.stringify({ ...p, tempo: undefined })).tempo).toBeNull()
  })
  it('joins beats and markers', () => near(beatsOf(emptyProject({ duration: 1, tempo: makeTempo(), markers: [0.2, 0.501] })), [0, 0.2, 0.5, 1]))
})
