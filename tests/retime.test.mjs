import { describe, expect, it } from 'vitest'
import { emptyProject, makeText } from '../src/engine/project'
import { retime, withTime } from '../src/engine/retime'

const phrase = (start, end, text) => { const w = text.split(' '); return { start, end, language: 'en', text, better: null, tokens: w.map((s, i) => [(i ? ' ' : '') + s, start + 0.1 + ((end - start - 0.1) * i) / w.length]) } }
const SONG = [phrase(4, 6, 'time stand still when im with you'), phrase(10, 12, 'and nobody nos the way'), phrase(20, 22, 'we are running through the rain')]
const L = (id, text, o = {}) => makeText(text, { id, name: id, start: 0, end: 5, ...o }), box = (l) => ({ x: l.props.x - 100, y: l.props.y - 20, w: 200, h: 40 })
const run = (layers, o = {}) => retime(emptyProject({ layers, duration: 30 }), { phrases: SONG, move: 0, lead: 0, hold: 0.4, ...o }, box), at = (r, id) => { const l = r.project.layers.find((x) => x.id === id); return [l.start, l.end] }
const A = 'Time stands still when I’m with you', B = 'And nobody knows the way', C = 'We are running through the rain'

describe('moving lyrics into time', () => {
  it('changes only the times', () => {
    const p = [L('a', A, { size: 77 }), L('b', B), L('c', C)], r = run(p)
    expect([at(r, 'a'), at(r, 'b'), at(r, 'c')]).toEqual([[4, 6.4], [10, 12.4], [20, 22.4]])
    expect(r.project.layers[0]).toEqual({ ...p[0], start: 4, end: 6.4 })
  })
  it('finds the order when all begin together', () => {
    const r = run([L('c', C), L('b', B), L('a', A)])
    expect([at(r, 'a')[0], at(r, 'b')[0], at(r, 'c')[0]]).toEqual([4, 10, 20])
    expect(r.project.layers.map((l) => l.id)).toEqual(['c', 'b', 'a'])
  })
  it('leaves alone what is not sung, and what is locked', () => {
    const r = run([L('t', 'Quux Fjord'), L('a', A), L('k', B, { locked: true })])
    expect(at(r, 't')).toEqual([0, 5]); expect(at(r, 'k')).toEqual([0, 5]); expect(at(r, 'a')[0]).toBe(4)
    expect(r.left.map((l) => l.id)).toEqual(['t'])
    expect(() => run([L('k', B, { locked: true })], { ids: ['k'] })).toThrow(/locked/)
    expect(() => run([L('t', 'Quux Fjord')])).toThrow(/None/)
    expect(() => run([L('a', A)], { ids: ['zz'] })).toThrow(/no layer/)
  })
  it('keeps texts together that stood next to each other', () => {
    const far = (y) => ({ props: { ...makeText('x').props, y } }), r = run([L('a', A, far(-200)), L('b', B, far(0)), L('c', C, { ...far(200), start: 5, end: 9 })])
    expect(at(r, 'a')).toEqual([4, 12.4]); expect(at(r, 'b')).toEqual([10, 12.4]); expect(at(r, 'c')).toEqual([20, 22.4])
  })
  it('spans a text with several lines, and follows the place of the music', () => {
    expect(at(run([L('a', `${A}\n${B}`)]), 'a')).toEqual([4, 12.4])
    const r = run([L('a', A), L('b', B)], { move: -8 })
    expect(at(r, 'a')).toEqual([0, 5]); expect(at(r, 'b')).toEqual([2, 4.4])
  })
  it('stretches keyframes that span the layer', () => {
    const keys = (...t) => ({ tracks: { x: t.map((q) => ({ t: q, v: q, ease: 'linear' })) } }), times = (l) => l.tracks.x.map((k) => k.t)
    expect(times(withTime(L('a', A, keys(0, 5)), 2, 4))).toEqual([0, 2])
    expect(times(withTime(L('a', A, keys(0, 1)), 2, 4))).toEqual([0, 1])
    expect(times(withTime(L('a', A, keys(0, 3)), 2, 4))[1]).toBeCloseTo(1.2)
  })
})
