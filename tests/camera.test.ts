import { beforeAll, describe, expect, it } from 'vitest'
import { arrange, buildFlight, cameraMove, FOCAL, frameLayer, poseOf, viewAt, type Flight } from '../src/engine/camera'
import { easeText, easing, FAMILIES, parseEase, type EaseFamily } from '../src/engine/easing'
import { alignLayer, sequence, styleOf, withStyle } from '../src/engine/layers'
import { animState, makeAnim } from '../src/engine/presets'
import { emptyProject, makeCamera, makeShape, makeText, parseProject } from '../src/engine/project'
import { parseAccents } from '../src/engine/render'

beforeAll(() => { (globalThis as { structuredClone?: unknown }).structuredClone ??= (v: unknown) => JSON.parse(JSON.stringify(v)) })
const rect = (o = {}) => makeShape('rect', { w: 400, h: 100, ...o })

describe('camera', () => {
  it('changes nothing at rest', () => {
    const l = rect({ props: { x: 10, y: 20, rotation: 5, scale: 2 } }), p = emptyProject({ layers: [l] })
    expect(poseOf(p, l, 0, viewAt(p.camera, 0))).toEqual({ x: 970, y: 560, r: 5, s: 2, cam: 1, alpha: 1, blur: 0 })
  })
  it('frames a rotated layer straight and centered', () => {
    const l = rect({ props: { x: 500, y: -300, z: 400, rotation: 70 } }), p = emptyProject({ layers: [l] }), to = frameLayer(p, l, 0.8)
    const pose = poseOf(p, l, 0, { ...to, dof: 0, focus: 0 })!
    expect([pose.x, pose.y, pose.r].map((v) => Math.round(v))).toEqual([960, 540, 0])
    expect(pose.s * 400).toBeCloseTo(1920 * 0.8)
  })
  it('gives parallax, hides what is behind and leaves pinned layers alone', () => {
    const p = emptyProject(), at = (z: number, pinned = false, cz = 0) => { const l = rect({ pinned, props: { z } }); return poseOf(p, l, 0, { x: 100, y: 0, z: cz, zoom: 1, rotation: 0, dof: 0, focus: 0 }) }
    expect(at(0)!.x).toBe(860)
    expect(at(FOCAL)!.x).toBe(910)
    expect(at(0, false, FOCAL)).toBeNull()
    expect(at(FOCAL, true)!.x).toBe(960)
  })
  const o: Flight = { layout: 'keep', travel: 0.5, fill: 0.7, ease: 'easeInOut', overview: true, stay: true }
  it('visits every layer', () => {
    const layers = [0, 1, 2].map((i) => rect({ start: 0, end: 2, props: { x: i * 900, rotation: i * 170 } })).reverse()
    const p = buildFlight(emptyProject({ duration: 8, layers }), layers.map((l) => l.id), o)
    ;[1, 3, 5].forEach((t, i) => expect(viewAt(p.camera, t).x).toBeCloseTo(i * 900, 0))
    expect(p.layers.every((l) => l.end === 8)).toBe(true)
    const r = p.camera.tracks.rotation!
    for (let i = 1; i < r.length; i++) expect(Math.abs(r[i].v - r[i - 1].v)).toBeLessThanOrEqual(180)
  })
  it('arranges without overlap', () => {
    for (const layout of ['row', 'stairs', 'tumble', 'spiral'] as const) {
      const out = arrange(Array.from({ length: 7 }, () => rect()), layout)
      const box = (l: (typeof out)[0]) => { const a = (l.props.rotation * Math.PI) / 180, w = Math.abs(Math.cos(a)) * 400 + Math.abs(Math.sin(a)) * 100, h = Math.abs(Math.sin(a)) * 400 + Math.abs(Math.cos(a)) * 100; return [l.props.x - w / 2, l.props.y - h / 2, l.props.x + w / 2, l.props.y + h / 2] }
      if (layout !== 'spiral') for (let i = 0; i < 7; i++) for (let j = 0; j < i; j++) { const a = box(out[i]), b = box(out[j]); expect(a[0] < b[2] - 2 && b[0] < a[2] - 2 && a[1] < b[3] - 2 && b[1] < a[3] - 2, `${layout} ${j} ${i}`).toBe(false) }
      expect(new Set(out.map((l) => `${l.props.x},${l.props.y}`)).size).toBe(7)
    }
  })
  it('punches on beats and shakes on a hit', () => {
    const p = emptyProject({ markers: [1, 2] })
    const c = cameraMove(p, 'beats', 0)
    expect(viewAt(c, 1).zoom).toBeCloseTo(1.09)
    expect(viewAt(c, 1.8).zoom).toBeCloseTo(1)
    expect(cameraMove(p, 'hit', 2).tracks.shake).toHaveLength(3)
  })
})

describe('adjustable easing', () => {
  it('runs from 0 to 1 for every family, direction and extreme setting', () => {
    for (const [family, f] of Object.entries(FAMILIES)) for (const dir of f.dirs ? (['in', 'out', 'inOut'] as const) : (['out'] as const)) for (const pick of ['min', 'max', 'def'] as const) {
      const text = easeText({ family: family as EaseFamily, dir, v: f.params.map((q) => q[pick]) }), fn = easing(text)
      expect([fn(0), fn(1)], text).toEqual([0, 1])
      for (let i = 1; i < 50; i++) expect(Number.isFinite(fn(i / 50)), text).toBe(true)
      if (!['steps', 'hold', 'bezier'].includes(family)) expect(Math.abs(fn(0.9999) - 1), text).toBeLessThan(0.02)
      expect(easeText(parseEase(text))).toBe(text)
    }
  })
  it('bounces as often and as high as asked', () => {
    const fn = easing('bounce(out,2,0.5)'), v = Array.from({ length: 2001 }, (_, i) => fn(i / 2000))
    const dips = v.filter((x, i) => i > 0 && i < 2000 && x < v[i - 1] && x <= v[i + 1])
    expect(dips.map((d) => Math.round(d * 100) / 100)).toEqual([0.5, 0.75])
  })
  it('overshoots more with a higher setting', () => {
    const top = (s: string) => Math.max(...Array.from({ length: 100 }, (_, i) => easing(s)(i / 100)))
    expect(top('back(out,4)')).toBeGreaterThan(top('back(out,1)'))
  })
  it('limits broken values', () => expect(parseEase('power(out,999)').v).toEqual([10]))
})

it('scales presets and supports a custom start', () => {
  const c = { i: 0, n: 1, w: 10, h: 100, cx: 0, cy: 0, t: 0 }
  expect(animState({ ...makeAnim('up'), amount: 2 }, 0, 0, c).dy).toBe(140)
  expect(animState(makeAnim('custom'), 0, 0, c)).toMatchObject({ dy: 80, sx: 0.6, op: 0 })
  expect(animState(makeAnim('custom'), 1, 1, c)).toMatchObject({ dy: 0, sx: 1, op: 1 })
})
it('finds accents', () => {
  expect(parseAccents('a *b* c', true)).toEqual({ text: 'a b c', mark: [false, false, true, false, false] })
  expect(parseAccents('2 * 3', true).text).toBe('2 * 3')
  expect(parseAccents('a *b*', false).text).toBe('a *b*')
})
it('aligns, sequences and copies styles', () => {
  const p = emptyProject()
  expect(alignLayer(p, rect(), 'left').props.x).toBe(-960 + 54 + 200)
  expect(alignLayer(p, rect({ props: { rotation: 90 } }), 'bottom').props.y).toBe(540 - 54 - 200)
  const a = rect({ start: 1, end: 2 }), b = rect({ start: 1, end: 3 })
  expect([...sequence([a, b], null).values()]).toEqual([{ start: 1, end: 3 }, { start: 3, end: 4 }])
  const styled = withStyle(rect(), styleOf(makeText('x', { strokeWidth: 9, in: makeAnim('pop') })))
  expect(styled).toMatchObject({ type: 'shape', strokeWidth: 9, in: { preset: 'pop' } })
  expect('font' in styled).toBe(false)
})
it('opens projects saved by version 0.1', () => {
  const old = JSON.parse(JSON.stringify(emptyProject({ layers: [makeText('a', { in: makeAnim('pop') })] })))
  delete old.camera; delete old.layers[0].in.amount; delete old.layers[0].in.from; delete old.layers[0].pinned; delete old.layers[0].accent; delete old.layers[0].props.z; delete old.layers[0].props.skew
  const p = parseProject(JSON.stringify(old))
  expect(p.camera).toEqual(makeCamera())
  expect(p.layers[0]).toMatchObject({ pinned: false, accent: null, in: { amount: 1, from: null }, props: { z: 0, skew: 0 } })
})
