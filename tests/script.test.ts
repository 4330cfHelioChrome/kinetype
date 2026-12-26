import { describe, expect, it } from 'vitest'
import { withStyle, styleOf } from '../src/engine/layers'
import { emptyProject, makeShape, makeText, parseProject } from '../src/engine/project'
import { codeOf, codeState, compile, EXAMPLES, MAX_SOURCE, NEW_CODE, ScriptError, type CodeCtx } from '../src/engine/script'

const run = (src: string, env: Record<string, number> = {}, values: Record<string, number> = {}) => { const s = compile(src); if (s instanceof ScriptError) throw s; return s.run(env, values) }
const fault = (src: string) => { const s = compile(src); if (!(s instanceof ScriptError)) throw new Error('compiled'); return `${s.line}: ${s.message}` }
const ctx = (o: Partial<CodeCtx> = {}): CodeCtx => ({ i: 0, n: 3, w: 50, h: 115, cx: 0, cy: 0, t: 0, size: 100, length: 4, time: 0, beat: 99, beats: 0, ...o })

describe('motion code', () => {
  it('calculates with the usual order of operations', () => {
    expect(run('x = 2 + 3 * 4 - 6 / 2').x).toBe(11)
    expect(run('x = -2 ^ 2; y = 2 ^ 3 ^ 2').x).toBe(-4)
    expect(run('y = 2 ^ 3 ^ 2').y).toBe(512)
    expect(run('x = (1 + 2) * 3 % 5').x).toBe(4)
    expect(run('x = 1 < 2 && 3 >= 3 ? 10 : 20').x).toBe(10)
    expect(run('x = not 0 and 1 or 5').x).toBe(1)
  })
  it('has names, assignments with an operation, comments and line breaks in brackets', () => {
    expect(run('a = 5 # five\na += 2 // seven\na *= 3\nx = max(\n  a,\n  1\n)').x).toBe(21)
  })
  it('branches', () => {
    const src = 'if t < 1 { x = 1 } else if t < 2 {\n x = 2\n} else {\n x = 3\n}\ny = 4'
    expect([0, 1, 2].map((t) => run(src, { t }).x)).toEqual([1, 2, 3])
    expect(run(src).y).toBe(4)
  })
  it('reads params, keeps them in their range and ignores foreign values', () => {
    const src = 'param jump = 2, 0, 5\nx = jump'
    expect(run(src).x).toBe(2)
    expect(run(src, {}, { jump: 99 }).x).toBe(5)
    expect(run(src, {}, { jump: NaN, other: 3 }).x).toBe(2)
    expect((compile('param a = 3') as { params: unknown[] }).params).toEqual([{ name: 'a', def: 3, min: 0, max: 6 }])
  })
  it('has keyframes, easing, springs and colors', () => {
    const src = 'x = keys(t, 0, 10, "linear", 1, 20, "hold", 2, 50)'
    expect([-1, 0.5, 1.5, 9].map((t) => run(src, { t }).x)).toEqual([10, 15, 20, 50])
    expect(run('x = ease(0.5, "linear"); y = spring(9)').y).toBeCloseTo(1)
    expect(run('color = mix("#000", "#ffffff", 0.5)').color).toBe('#808080')
    expect(run('color = hsl(120, 50, 40)').color).toBe('hsl(120 50% 40%)')
  })
  it('falls back to the rest value when a result is not usable', () => {
    expect(run('x = 1 / 0; y = sqrt("a"); scale = "big"; color = 5')).toMatchObject({ x: 0, y: 0, scale: 1, color: '' })
  })
  it('names the line and the likely word of a mistake', () => {
    expect(fault('x = 1\ny = sizee * 2')).toBe('2: "sizee" has no value yet. Did you mean "size"?')
    expect(fault('x = sine(1)')).toContain('Did you mean "sin"')
    expect(fault('x = 1 +')).toBe('1: A value is missing before the end of the code.')
    expect(fault('x = (1')).toContain('")" is missing')
    expect(fault('\n\nt = 1')).toContain('3: "t" is given by the program')
    expect(fault('x = clamp()')).toContain('takes 1 to 3 values, not 0')
    expect(fault('x 5')).toContain('"=" is missing')
    expect(fault('a = a + 1')).toContain('no value yet')
    expect(fault('x = "abc')).toContain('closing quote')
    expect(fault('if 1 { x = 1')).toContain('"}" is missing')
    expect(fault('x = 1 }')).toContain('has no "{"')
  })
  it('cannot reach anything outside, and stays bounded', () => {
    for (const bad of ['x = constructor', 'x = window', 'x = toString()', 'x = constructor("return 1")()', 'x = a.b', 'x = this', 'x = `a`', 'x = [1]', '__proto__ += 1']) expect(compile(bad), bad).toBeInstanceOf(ScriptError)
    expect(run('__proto__ = 5; x = __proto__').x).toBe(5)
    expect(fault('x = ' + '('.repeat(5000) + '1')).toContain('Too many brackets')
    expect(fault('x = ' + '-'.repeat(5000) + '1')).toContain('Too many')
    expect(fault('if 1 {'.repeat(3000))).toContain('Too many')
    expect(fault('if 1 {} ' + 'else if 1 {} '.repeat(1400))).toContain('Too many')
    expect(fault('#'.repeat(MAX_SOURCE + 1))).toContain('too long')
  })
  it('squashes without changing the area, on the baseline when asked', () => {
    const s = codeState(codeOf({ name: '', unit: 'char', source: 'squash = 0.5; anchory = 1' }), ctx())
    expect(s.sx! * s.sy!).toBeCloseTo(1)
    expect(s.sy).toBe(0.5)
    expect(s.oy).toBeCloseTo(35)
    expect(codeState(codeOf({ name: '', unit: 'char', source: 'squash = 5' }), ctx()).sx).toBeCloseTo(20)
  })
  it('goes on where it was after a split', () => {
    expect(codeState({ ...codeOf({ name: '', unit: 'char', source: 'x = t' }), offset: 2 }, ctx({ t: 1 })).dx).toBe(3)
  })
  it('ships examples that work and move', () => {
    for (const e of [...EXAMPLES, { id: 'new', name: 'New', unit: 'char' as const, source: NEW_CODE }]) {
      expect(compile(e.source), e.name).not.toBeInstanceOf(ScriptError)
      const states = [0.05, 0.3, 0.6, 1.1].map((t) => JSON.stringify(codeState(codeOf(e), ctx({ t, i: 1 }))))
      expect(new Set(states).size, e.name).toBeGreaterThan(1)
    }
  })
  it('is part of a style and survives a project file', () => {
    const l = { ...makeText('a'), code: codeOf(EXAMPLES[0]) }
    expect(withStyle(makeShape('rect'), styleOf(l)).code).toEqual(l.code)
    expect(parseProject(JSON.stringify(emptyProject({ layers: [l] }))).layers[0].code).toEqual(l.code)
    const raw = JSON.parse(JSON.stringify(emptyProject({ layers: [l] })))
    raw.layers[0].code = { source: 'x = 1', unit: 'bad', values: { a: 'b' } }
    expect(parseProject(JSON.stringify(raw)).layers[0].code).toEqual({ name: 'Code', source: 'x = 1', unit: 'char', values: {}, offset: 0 })
    raw.layers[0].code = { source: 5 }; delete raw.layers[0].props.sx
    expect(parseProject(JSON.stringify(raw)).layers[0]).toMatchObject({ code: null, props: { sx: 1 } })
  })
})
