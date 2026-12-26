import { describe, expect, it } from 'vitest'
import { curveOf, makePath, scalePath } from '../src/engine/curve'
import { emptyProject, makeText, parseProject } from '../src/engine/project'

const near = (a: { x: number; y: number; a: number }, x: number, y: number, deg: number, tol = 0) => { expect(a.x).toBeCloseTo(x, tol); expect(a.y).toBeCloseTo(y, tol); expect((a.a * 180) / Math.PI).toBeCloseTo(deg, tol) }
describe('text curves', () => {
  it('bends an arc by the given angle, up or down', () => {
    const up = curveOf(makePath('arc', 100), 180, 1000, 'center'), r = 1000 / Math.PI
    near(up.at(0), 0, 0, 0)
    near(up.at(500), r, r, 90)
    near(curveOf(makePath('arc', 100), -180, 1000, 'center').at(500), r, -r, -90)
    near(curveOf(makePath('arc', 100), 0, 1000, 'center').at(300), 300, 0, 0)
  })
  it('runs around a circle, outside and inside', () => {
    const p = { ...makePath('circle', 100), radius: 200 }, quarter = Math.PI * 100
    near(curveOf(p, 0, 1, 'center').at(0), 0, -200, 0)
    near(curveOf(p, 0, 1, 'center').at(quarter), 200, 0, 90)
    near(curveOf({ ...p, inside: true }, 0, 1, 'center').at(0), 0, 200, 0)
    near(curveOf({ ...p, inside: true }, 0, 1, 'center').at(quarter), 200, 0, -90)
  })
  it('moves at an even pace along waves and free curves', () => {
    for (const kind of ['wave', 'free'] as const) {
      const c = curveOf(makePath(kind, 100), 0, 900, 'center')
      for (let s = -400; s < 400; s += 20) { const a = c.at(s), b = c.at(s + 1); expect(Math.hypot(b.x - a.x, b.y - a.y), `${kind} ${s}`).toBeCloseTo(1, 1) }
    }
  })
  it('anchors a free curve by alignment and goes on straight past its ends', () => {
    const p = { ...makePath('free', 100), points: [[0, 0], [100, 0], [200, 0], [300, 0]] as [[number, number], [number, number], [number, number], [number, number]] }
    near(curveOf(p, 0, 50, 'left').at(0), 0, 0, 0)
    near(curveOf(p, 0, 50, 'center').at(0), 150, 0, 0)
    near(curveOf(p, 0, 50, 'right').at(40), 340, 0, 0)
  })
  it('scales with the text', () => expect(scalePath(makePath('circle', 100), 2)).toEqual(makePath('circle', 200)))
})

describe('old projects', () => {
  it('open with straight text', () => {
    const p = emptyProject({ layers: [makeText('Old')] }), raw = JSON.parse(JSON.stringify(p))
    delete raw.layers[0].path; delete raw.layers[0].props.bend; delete raw.layers[0].props.along
    const l = parseProject(JSON.stringify(raw)).layers[0]
    expect(l.type === 'text' && l.path).toBe(null)
    expect(l.props.along).toBe(0)
  })
})
