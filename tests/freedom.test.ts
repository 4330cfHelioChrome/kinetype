import { describe, expect, it } from 'vitest'
import { keepBits, lettersOf, makeBit, resetBits, withBits } from '../src/engine/bits'
import { curveOf, lifted } from '../src/engine/curve'
import { followDrawing } from '../src/engine/layers'
import { evalTrack, still, toggleKey, withProp } from '../src/engine/keyframes'
import { livePaths, pathName, readPath, writePath } from '../src/engine/paths'
import { boundsOf, node, refit, scaleNodes, smooth, toDrawing } from '../src/engine/pen'
import { emptyProject, makeShape, makeText, parseProject, TEMPLATES } from '../src/engine/project'
import { perimeter } from '../src/engine/shapes'
import type { Layer, TextLayer } from '../src/engine/types'

describe('keyframes on any value', () => {
  const text = makeText('AB', { shadow: { color: '#000000', blur: 10, x: 0, y: 0 } })
  it('reads and writes numbers and colors by path', () => {
    expect(readPath(text, 'shadow.blur')).toBe(10)
    expect(readPath(text, 'depth.size')).toBeUndefined()
    expect(writePath(text, 'depth.size', 5)).toBe(text)
    const next = writePath(text, 'fill.color', 0x00ff10)
    expect(next.fill!.color).toBe('#00ff10')
    expect(text.fill!.color).toBe('#ffffff')
  })
  it('animates a color through its parts', () => {
    let l: Layer = toggleKey<string, Layer>(text, 'fill.color', 0)
    l = withProp<string, Layer>(l, 'fill.color', 1, 0x000000)
    l = { ...l, tracks: { 'fill.color': l.tracks['fill.color']!.map((k) => ({ ...k, ease: 'linear' })) } }
    expect((still(l, 0.5) as TextLayer).fill!.color).toBe('#808080')
    expect(livePaths(still(l, 0.5))).toEqual([])
    expect(evalTrack([{ t: 0, v: 0xff0000, ease: 'linear' }, { t: 1, v: 0x0000ff, ease: 'linear' }], 0.5, true)).toBe(0x800080)
  })
  it('keeps the value when the last keyframe goes', () => {
    const on = toggleKey<string, Layer>(text, 'shadow.blur', 0)
    expect(on.tracks['shadow.blur']).toHaveLength(1)
    const off = toggleKey<string, Layer>(on, 'shadow.blur', 0)
    expect(off.tracks['shadow.blur']).toBeUndefined()
    expect(off.shadow!.blur).toBe(10)
  })
  it('sleeps while the effect is switched off', () => {
    const l = { ...toggleKey<string, Layer>(text, 'shadow.blur', 0), shadow: null }
    expect(still(l, 1)).toBe(l)
  })
  it('names only what can have keyframes', () => {
    expect(pathName('bits.2.x')).toBe('Letter 3 X')
    expect(pathName('__proto__.x')).toBeUndefined()
    expect(pathName('constructor')).toBeUndefined()
  })
})

describe('single letters', () => {
  const l = withBits(makeText('ab cd'), [2], () => makeBit({ x: 7 })), key = { ...l, tracks: { 'bits.2.x': [{ t: 0, v: 7, ease: 'linear' }] } }
  it('follows its letter when the text changes', () => {
    expect(lettersOf(l)).toEqual(['a', 'b', 'c', 'd'])
    const more = keepBits(key, { ...key, text: 'xx ab cd' })
    expect(Object.keys(more.bits)).toEqual(['4'])
    expect(Object.keys(more.tracks)).toEqual(['bits.4.x'])
    expect(Object.keys(keepBits(l, { ...l, text: 'ab cd!' }).bits)).toEqual(['2'])
    expect(Object.keys(keepBits(l, { ...l, text: 'ab d' }).bits)).toEqual([])
  })
  it('resets with its keyframes', () => { const r = resetBits(key, [2]); expect([r.bits, r.tracks]).toEqual([{}, {}]) })
})

describe('drawings', () => {
  it('turns every shape into points of the same size', () => {
    for (const k of ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'line', 'arrow', 'heart', 'cross', 'bubble'] as const) {
      const l = makeShape(k), d = toDrawing(l), b = boundsOf(scaleNodes(d.nodes, d.w, d.h), d.closed)
      expect(d.shape, k).toBe('path')
      expect(Math.abs(perimeter(d) / perimeter(l) - 1), k).toBeLessThan(0.03)
      expect([b.x + b.w / 2, b.y + b.h / 2].map((v) => Math.abs(v) < 0.01), k).toEqual([true, true])
    }
  })
  it('stays in place when the box is fitted', () => {
    const l = makeShape('path', { w: 100, h: 100, nodes: [node(0, 0), node(1, 0), node(1, 1)], props: { rotation: 90, scale: 2, x: 5 } }), f = refit(l)
    expect([f.w, f.h]).toEqual([100, 100])
    // The middle (50, 50) is turned to (-50, 50) and doubled.
    expect([f.props.x, f.props.y].map(Math.round)).toEqual([-95, 100])
  })
  it('makes few points from a hand-drawn circle', () => {
    const raw = Array.from({ length: 200 }, (_, i): [number, number] => [Math.cos(i / 31.8) * 100, Math.sin(i / 31.8) * 100]), ns = smooth(raw, true, 2)
    expect(ns.length).toBeLessThan(24)
    expect(Math.abs(boundsOf(ns, true).w - 200)).toBeLessThan(6)
  })
})

describe('text on a drawing', () => {
  it('sits above the line', () => {
    const d = makeShape('path', { w: 400, h: 100, nodes: [node(-0.5, 0), node(0.5, 0)], closed: false, strokeWidth: 10 }), l = followDrawing(makeText('hi', { size: 100 }), d)
    const at = (v: number) => lifted(curveOf(l.path!, 0, 100, 'center'), v).at(0).y
    expect(l.path!.lift).toBe(47)
    expect(Math.round(at(47))).toBe(-47)
    expect(at(0)).toBeCloseTo(0)
  })
})

describe('files', () => {
  it('keeps the new fields', () => {
    const l = withBits(makeText('ab', { more: [{ phase: 'loop', spec: { preset: 'pulse', speed: 1, amount: 1, stagger: 0, unit: 'char', color: '#ffffff' } }], fill: { color: '#ffffff', color2: '#000000', angle: 0, mid: [{ at: 0.5, color: '#ff0000' }], kind: 'radial' } }), [1], () => makeBit({ y: 3 }))
    const p = emptyProject({ layers: [l, makeShape('path', { nodes: [node(0, 0), node(1, 1)], closed: false })], tracks: { 'look.grain': [{ t: 0, v: 1, ease: 'linear' }] } })
    expect(parseProject(JSON.stringify(p))).toEqual(JSON.parse(JSON.stringify(p, null)))
  })
  it('opens older files and drops what is broken', () => {
    const p = JSON.parse(JSON.stringify(TEMPLATES[1].make()))
    delete p.tracks
    for (const l of p.layers) { delete l.more; delete l.bits; delete l.nodes; l.tracks = { nonsense: [{ t: 0, v: 1 }], x: [{ t: 0, v: 1, ease: 'linear' }], 'fill.color': 'bad' } }
    const q = parseProject(JSON.stringify(p))
    expect(q.tracks).toEqual({})
    expect(q.layers.every((l) => l.more.length === 0 && Object.keys(l.tracks).join() === 'x')).toBe(true)
  })
})
