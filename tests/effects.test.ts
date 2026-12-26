import { describe, expect, it } from 'vitest'
import { mixColor } from '../src/engine/color'
import { mirrorEase, easing } from '../src/engine/easing'
import { EFFECTS, toggleEffect } from '../src/engine/effects'
import { changeKeys, dropKeys, reverseKeys, stretched } from '../src/engine/keyframes'
import { styleOf, withStyle } from '../src/engine/layers'
import { emptyProject, makeShape, makeText, parseProject } from '../src/engine/project'
import { maskRows } from '../src/engine/render'
import { perimeter, trimDash } from '../src/engine/shapes'
import { COUNTER, counterText, shown } from '../src/engine/text'

describe('counter', () => {
  const at = (o: object, t: number) => counterText({ ...COUNTER, ease: 'linear', ...o }, t)
  it('counts between its ends and stays there', () => {
    expect(at({}, -1)).toBe('0')
    expect(at({}, 1)).toBe('50')
    expect(at({}, 9)).toBe('100')
    expect(at({ from: 10, to: 0, delay: 1 }, 2)).toBe('5')
  })
  it('formats thousands, decimals and clocks', () => {
    expect(at({ to: 1234567.891, decimals: 2 }, 9)).toBe('1,234,567.89')
    expect(at({ to: -1234 }, 9)).toBe('-1,234')
    expect(at({ to: 1234, format: 'plain' }, 9)).toBe('1234')
    expect(at({ to: 59.96, format: 'clock', decimals: 1 }, 9)).toBe('1:00.0')
    expect(at({ to: 3725, format: 'clock' }, 9)).toBe('1:02:05')
    expect(at({ from: -0.2, to: -0.2 }, 0)).toBe('0')
  })
  it('replaces {n} and changes the case', () => {
    expect(shown(makeText('up {n}%', { counter: COUNTER, letters: 'upper' }), 9).text).toBe('UP 100%')
    const l = makeText('{n}')
    expect(shown(l, 1)).toBe(l)
  })
})

describe('several keyframes', () => {
  const k = (t: number, v: number, ease = 'linear') => ({ t, v, ease })
  const l = makeText('a', { tracks: { x: [k(0, 0, 'easeIn'), k(1, 10), k(3, 30)], y: [k(1, 5)] } }), refs = [{ prop: 'x', t: 0 }, { prop: 'x', t: 1 }, { prop: 'y', t: 1 }]
  it('move together, but not onto others or out of the layer', () => {
    const next = changeKeys(l as never, refs, 4, (q) => ({ ...q, t: q.t + 1 })) as unknown as typeof l
    expect(next.tracks.x!.map((q) => q.t)).toEqual([1, 2, 3])
    expect(next.tracks.y![0].t).toBe(2)
    expect(changeKeys(l as never, refs, 4, (q) => ({ ...q, t: q.t + 2 }))).toBeNull()
    expect(changeKeys(l as never, refs, 4, (q) => ({ ...q, t: q.t - 1 }))).toBeNull()
  })
  it('stretch from the first one', () => expect([0, 1].map(stretched(refs, 2.5))).toEqual([0, 2.5]))
  it('run backwards with mirrored easing', () => {
    const { next } = reverseKeys(l as never, refs.slice(0, 2)) as unknown as { next: typeof l }
    expect(next.tracks.x!.map((q) => [q.t, q.v])).toEqual([[0, 10], [1, 0], [3, 30]])
    expect(easing(next.tracks.x![0].ease)(0.3)).toBeCloseTo(1 - easing('easeIn')(0.7))
  })
  it('mirrors a custom curve', () => expect(easing(mirrorEase('bezier(0.2,0,0.6,1)'))(0.3)).toBeCloseTo(1 - easing('bezier(0.2,0,0.6,1)')(0.7), 3))
  it('delete together and keep the value', () => {
    const next = dropKeys(l as never, refs) as unknown as typeof l
    expect(next.tracks.y).toBeUndefined()
    expect(next.props.y).toBe(5)
    expect(next.tracks.x!).toHaveLength(1)
  })
})

describe('effects', () => {
  it('switch on and off again', () => {
    for (const e of EFFECTS) {
      const l = makeText('a'), on = toggleEffect(l, e)
      expect(e.on(l), e.id).toBe(false)
      expect(e.on(on), e.id).toBe(true)
      expect(e.on(toggleEffect(on, e)), e.id).toBe(false)
    }
  })
  it('travel with a style and through a file', () => {
    const l = EFFECTS.filter((e) => ['block', 'split', 'echo', 'underline'].includes(e.id)).reduce(toggleEffect, makeText('a'))
    expect(withStyle(makeText('b'), styleOf(l)).copies).toEqual(l.copies)
    expect(parseProject(JSON.stringify(emptyProject({ layers: [l] }))).layers[0]).toEqual(l)
  })
  it('repairs broken settings and fills in what old files lack', () => {
    const p = emptyProject({ layers: [makeText('a')] }) as unknown as { look?: object; layers: Record<string, unknown>[] }
    delete p.look
    p.layers[0].copies = { count: 'many', color: 3 }
    delete p.layers[0].choppy
    const l = parseProject(JSON.stringify(p))
    expect(l.look.grain).toBe(0)
    expect(l.layers[0].copies!.count).toBe(5)
    expect(l.layers[0].copies!.color).toBeNull()
    expect(l.layers[0].choppy).toBe(0)
  })
})

describe('shapes and masks', () => {
  it('measures outlines', () => {
    expect(perimeter(makeShape('rect', { w: 100, h: 50 }))).toBe(300)
    expect(perimeter(makeShape('ellipse', { w: 100, h: 100 }))).toBeCloseTo(Math.PI * 100)
    expect(perimeter(makeShape('line', { w: 80 }))).toBe(80)
  })
  it('trims lines', () => {
    expect(trimDash(100, 0, 1, 0, true)).toBeNull()
    expect(trimDash(100, 0.6, 0.5, 0, true)).toBe(false)
    expect(trimDash(100, 0.25, 0.75, 0, true)).toEqual({ dash: [50, 50], offset: -25 })
  })
  it('knows which rows are masks', () => {
    const w = makeText('w'), inside = makeShape('rect', { mask: { row: w.row, invert: false } }), lost = makeShape('rect', { mask: { row: 'gone', invert: false } })
    expect([...maskRows(emptyProject({ layers: [w, inside, lost] }))]).toEqual([w.row])
  })
  it('mixes colors', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixColor('red', '#fff', 0.2)).toBe('red')
  })
})
