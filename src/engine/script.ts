import { easing } from './easing'
import { rand, type Ctx, type UnitState } from './presets'
import type { CodeSpec, Unit } from './types'

/*
 * A small language for motion. Project files travel between people, so code in them must not be able to do
 * anything except calculate: there are no loops, no property access and no way to reach the page.
 */

type Val = number | string
type Fn = (m: Val[]) => Val
export interface Param { name: string; def: number; min: number; max: number }
export interface Script { params: Param[]; run: (env: Record<string, number>, values: Record<string, number>) => Record<string, Val> }
export class ScriptError extends Error {
  line: number
  constructor(message: string, line: number) { super(message); this.line = line }
}

const TAU = Math.PI * 2
const num = (v: Val | undefined) => (typeof v === 'number' ? v : NaN)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const noise = (x: number, seed = 0) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return (rand(i, seed) * (1 - s) + rand(i + 1, seed) * s) * 2 - 1 }
const n = (fn: (...a: number[]) => number) => (...a: Val[]) => fn(...a.map(num))
const rgb = (c: Val): number[] | null => {
  const h = typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c)?.[1]
  if (!h) return null
  const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16))
}
/** Value of time/value pairs at x. A text after a value is the easing towards the next one. */
function keys(x: Val, ...a: Val[]): number {
  const pts: { t: number; v: number; e: string }[] = []
  for (let i = 0; i < a.length;) {
    const p = { t: num(a[i]), v: num(a[i + 1]), e: 'easeInOut' }
    i += 2
    if (typeof a[i] === 'string') p.e = a[i++] as string
    pts.push(p)
  }
  const at = num(x)
  if (!pts.length) return NaN
  if (at <= pts[0].t) return pts[0].v
  for (let i = 1; i < pts.length; i++) if (at < pts[i].t) { const p = pts[i - 1], q = pts[i]; return p.v + (q.v - p.v) * easing(p.e)((at - p.t) / (q.t - p.t)) }
  return pts[pts.length - 1].v
}

/** name: [fewest arguments, most arguments, function] */
const FUNCS = new Map<string, [number, number, (...a: Val[]) => Val]>([
  ['sin', [1, 1, n(Math.sin)]], ['cos', [1, 1, n(Math.cos)]], ['tan', [1, 1, n(Math.tan)]], ['atan2', [2, 2, n(Math.atan2)]],
  ['abs', [1, 1, n(Math.abs)]], ['sign', [1, 1, n(Math.sign)]], ['sqrt', [1, 1, n((v) => Math.sqrt(Math.max(0, v)))]], ['pow', [2, 2, n((a, b) => a ** b)]], ['exp', [1, 1, n(Math.exp)]], ['log', [1, 1, n(Math.log)]],
  ['floor', [1, 1, n(Math.floor)]], ['ceil', [1, 1, n(Math.ceil)]], ['round', [1, 1, n(Math.round)]], ['fract', [1, 1, n((v) => v - Math.floor(v))]], ['mod', [2, 2, n((a, b) => a - b * Math.floor(a / b))]],
  ['min', [1, 20, n(Math.min)]], ['max', [1, 20, n(Math.max)]], ['clamp', [1, 3, n((v, a = 0, b = 1) => clamp(v, a, b))]],
  ['lerp', [3, 3, n((a, b, k) => a + (b - a) * k)]], ['map', [5, 5, n((v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a), 0, 1))]],
  ['smooth', [3, 3, n((a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) })]],
  ['wave', [1, 1, n((v) => Math.sin(v * TAU))]], ['rand', [1, 2, n((a, b = 0) => rand(a, b))]], ['noise', [1, 2, n(noise)]],
  ['spring', [1, 3, n((t, speed = 2, damping = 5) => (t <= 0 ? 0 : 1 - Math.exp(-damping * t) * Math.cos(speed * TAU * t)))]],
  ['ease', [2, 2, (v, e) => (typeof e === 'string' ? easing(e)(num(v)) : NaN)]], ['keys', [3, 80, keys]],
  ['mix', [3, 3, (a, b, k) => { const p = rgb(a), q = rgb(b), f = clamp(num(k), 0, 1); return p && q ? `#${p.map((v, i) => Math.round(v + (q[i] - v) * f).toString(16).padStart(2, '0')).join('')}` : NaN }]],
  ['hsl', [3, 3, (h, s, l) => `hsl(${num(h) || 0} ${clamp(num(s), 0, 100) || 0}% ${clamp(num(l), 0, 100) || 0}%)`]],
])

export const INPUTS: [string, string][] = [
  ['t', 'Seconds since the layer started'], ['left', 'Seconds until the layer ends'], ['length', 'Length of the layer in seconds'], ['p', 'Progress of the layer, 0 to 1'],
  ['i', 'Number of the letter, word or line, from 0'], ['n', 'How many there are'], ['w', 'Its width in pixels'], ['h', 'Its line height in pixels'], ['size', 'Font size, or the height of a shape'],
  ['cx', 'Its distance from the center, sideways'], ['cy', 'Its distance from the center, downwards'], ['beat', 'Seconds since the last beat or marker (99 before the first)'], ['beats', 'Beats and markers passed so far'], ['time', 'Seconds since the project started'],
  ['pi', '3.14159'], ['tau', '6.28318, a full turn for sin and cos'],
]
export const OUTPUTS: [string, string, number | null][] = [
  ['x', 'Move right, in pixels', 0], ['y', 'Move down, in pixels', 0], ['squash', 'Above 0 flat and wide, below 0 tall and thin. The area stays the same.', 0], ['width', 'Stretch sideways, 1 is normal', 1], ['height', 'Stretch upright, 1 is normal', 1],
  ['scale', 'Size, 1 is normal', 1], ['rotate', 'Turn, in degrees', 0], ['slant', 'Slant, in degrees', 0], ['opacity', '0 to 1', 1], ['blur', 'In pixels', 0],
  ['anchorx', 'Point that stays in place: 0 left, 1 right', 0.5], ['anchory', 'Point that stays in place: 0 top, 1 baseline', 0.5], ['color', 'A color: "#ffcc00", hsl(), mix()', null],
]
export const FUNC_HELP: [string, string][] = [
  ['wave(v)', 'Sine wave that repeats every 1'], ['ease(v, "back(out,2)")', 'Any easing of the program, for v from 0 to 1'], ['spring(t, speed, damping)', 'Goes from 0 to 1 and swings around it'],
  ['keys(t, 0,-200,"bounceOut", 0.6,0)', 'Keyframes: time, value, and the easing to the next'], ['smooth(a, b, v)', '0 below a, 1 above b, soft in between'], ['map(v, a, b, c, d)', 'Turns the range a..b into c..d'],
  ['lerp(a, b, k)', 'Blend of two numbers'], ['mix("#f00", "#00f", k)', 'Blend of two colors'], ['hsl(hue, saturation, lightness)', 'Color from 0..360, 0..100, 0..100'], ['rand(i, seed)', 'Fixed random number from 0 to 1'], ['noise(v, seed)', 'Soft random movement from -1 to 1'],
  ['clamp(v, a, b)', 'Keeps v between a and b'], ['fract  mod  floor  ceil  round', 'Rounding and remainders'], ['sin  cos  tan  atan2  abs  sign  sqrt  pow  exp  log  min  max', 'The usual functions'],
]
const READS = new Set(INPUTS.map(([k]) => k)), WRITES = new Set(OUTPUTS.map(([k]) => k))
const WORDS = new Set(['param', 'if', 'else', 'and', 'or', 'not'])

interface Tok { k: 'num' | 'str' | 'id' | 'op' | 'end' | 'eof'; v: string; line: number }
const TOKEN = /[ \t\r]+|(?:#|\/\/)[^\n]*|(\n|;)|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|"([^"\n]*)"|'([^'\n]*)'|([A-Za-z_]\w*)|(\*\*|[<>=!]=|&&|\|\||[+\-*/%]=|[-+*/%^<>=!?:(){},])/giy

export const MAX_SOURCE = 20000
function tokens(src: string): Tok[] {
  if (src.length > MAX_SOURCE) throw new ScriptError(`The code is too long. The limit is ${MAX_SOURCE} characters.`, 1)
  const out: Tok[] = []
  let line = 1
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(src)
    if (!m) throw new ScriptError(/["']/.test(src[at]) ? 'This text has no closing quote.' : `"${src[at]}" cannot be used here.`, line)
    if (m[1]) { out.push({ k: 'end', v: m[1], line }); if (m[1] === '\n') line++ }
    else if (m[2]) out.push({ k: 'num', v: m[2], line })
    else if (m[3] !== undefined || m[4] !== undefined) out.push({ k: 'str', v: m[3] ?? m[4], line })
    else if (m[5]) out.push({ k: 'id', v: m[5], line })
    else if (m[6]) out.push({ k: 'op', v: m[6], line })
  }
  out.push({ k: 'eof', v: '', line })
  return out
}

const LEVELS: string[][] = [['||', 'or'], ['&&', 'and'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']]
const OPS: Record<string, (a: Val, b: Val) => Val> = {
  '||': (a, b) => a || b, '&&': (a, b) => a && b, '==': (a, b) => (a === b ? 1 : 0), '!=': (a, b) => (a !== b ? 1 : 0),
  '<': (a, b) => (num(a) < num(b) ? 1 : 0), '>': (a, b) => (num(a) > num(b) ? 1 : 0), '<=': (a, b) => (num(a) <= num(b) ? 1 : 0), '>=': (a, b) => (num(a) >= num(b) ? 1 : 0),
  '+': (a, b) => num(a) + num(b), '-': (a, b) => num(a) - num(b), '*': (a, b) => num(a) * num(b), '/': (a, b) => num(a) / num(b), '%': (a, b) => num(a) % num(b),
}

/** The known name closest to a mistyped one. */
function nearest(word: string, names: Iterable<string>): string {
  const dist = (a: string, b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next }
    return row[b.length]
  }
  let best = '', d = word.length > 3 ? 3 : 2
  for (const x of names) { const q = dist(word.toLowerCase(), x); if (q < d) { d = q; best = x } }
  return best ? ` Did you mean "${best}"?` : ''
}

function build(src: string): Script {
  const toks = tokens(src), slots = new Map<string, number>(), params: Param[] = []
  let at = 0, depth = 0
  const slot = (name: string) => { let s = slots.get(name); if (s === undefined) slots.set(name, s = slots.size); return s }
  for (const [k] of INPUTS) slot(k)
  for (const [k] of OUTPUTS) slot(k)
  const peek = () => toks[at], next = () => toks[at++]
  const is = (v: string) => (peek().k === 'op' || peek().k === 'id') && peek().v === v
  const eat = (v: string) => is(v) && !!next()
  const show = (t: Tok) => (t.k === 'eof' ? 'the end of the code' : t.k === 'end' ? 'the end of the line' : `"${t.v}"`)
  const need = (v: string) => { if (!eat(v)) throw new ScriptError(`"${v}" is missing before ${show(peek())}.`, peek().line) }
  const gap = () => { while (peek().k === 'end') next() }
  /** Inside brackets a line may break anywhere. */
  const nested = <T,>(fn: () => T): T => { if (++depth > 60) throw new ScriptError('Too many brackets inside each other.', peek().line); const v = fn(); depth--; return v }

  const binary = (level: number): Fn => {
    if (level === LEVELS.length) return unary()
    let a = binary(level + 1)
    while (LEVELS[level].some(is)) {
      const word = next().v, op = OPS[{ or: '||', and: '&&' }[word] ?? word]
      gap()
      const l = a, r = binary(level + 1)
      a = word === 'or' || word === '||' ? (m) => l(m) || r(m) : word === 'and' || word === '&&' ? (m) => l(m) && r(m) : (m) => op(l(m), r(m))
    }
    return a
  }
  const unary = (): Fn => nested(() => {
    if (eat('-')) { const v = unary(); return (m) => -num(v(m)) }
    if (eat('+')) return unary()
    if (eat('!') || eat('not')) { const v = unary(); return (m) => (v(m) ? 0 : 1) }
    const a = primary()
    if (eat('^') || eat('**')) { const b = unary(); return (m) => num(a(m)) ** num(b(m)) }
    return a
  })
  const primary = (): Fn => {
    const t = next()
    if (t.k === 'num') { const v = Number(t.v); return () => v }
    if (t.k === 'str') { const v = t.v; return () => v }
    if (t.k === 'op' && t.v === '(') { gap(); const v = expr(); gap(); need(')'); return v }
    if (t.k === 'id' && !WORDS.has(t.v)) {
      if (is('(')) {
        next()
        const f = FUNCS.get(t.v), args: Fn[] = []
        if (!f) throw new ScriptError(`There is no function "${t.v}".${nearest(t.v, FUNCS.keys())}`, t.line)
        gap()
        while (!is(')')) { args.push(expr()); gap(); if (!eat(',')) break; gap() }
        need(')')
        if (args.length < f[0] || args.length > f[1]) throw new ScriptError(`${t.v}() takes ${f[0] === f[1] ? f[0] : `${f[0]} to ${f[1]}`} value${f[1] === 1 ? '' : 's'}, not ${args.length}.`, t.line)
        const fn = f[2]
        return (m) => fn(...args.map((a) => a(m)))
      }
      const s = slots.get(t.v)
      if (s === undefined) throw new ScriptError(FUNCS.has(t.v) ? `${t.v} is a function: write ${t.v}(...).` : `"${t.v}" has no value yet.${nearest(t.v, slots.keys())}`, t.line)
      return (m) => m[s]
    }
    throw new ScriptError(`A value is missing before ${show(t)}.`, t.line)
  }
  const expr = (): Fn => nested(() => {
    const c = binary(0)
    if (!eat('?')) return c
    gap(); const a = expr(); gap(); need(':'); gap()
    const b = expr()
    return (m) => (c(m) ? a(m) : b(m))
  })

  type Stmt = (m: Val[]) => void
  const block = (): Stmt => {
    const list: Stmt[] = []
    gap()
    while (!is('}') && peek().k !== 'eof') {
      list.push(nested(statement))
      if (peek().k !== 'end' && peek().k !== 'eof' && !is('}')) throw new ScriptError(`${show(peek())} is not expected here.`, peek().line)
      gap()
    }
    return (m) => { for (const s of list) s(m) }
  }
  const braces = () => { gap(); need('{'); const b = block(); need('}'); return b }
  const branch = (): Stmt => {
    const c = expr(), yes = braces(), mark = at
    gap()
    if (!eat('else')) { at = mark; return (m) => { if (c(m)) yes(m) } }
    gap()
    const no = eat('if') ? nested(branch) : braces()
    return (m) => { (c(m) ? yes : no)(m) }
  }
  const literal = () => { const line = peek().line, neg = eat('-'), t = next(); if (t.k !== 'num') throw new ScriptError('A param needs plain numbers: param name = value, lowest, highest', line); return neg ? -Number(t.v) : Number(t.v) }
  const statement = (): Stmt => {
    if (eat('if')) return branch()
    const isParam = eat('param'), t = next()
    if (t.k !== 'id' || WORDS.has(t.v)) throw new ScriptError(`A line starts with a name, like "y = 10", not with ${show(t)}.`, t.line)
    if (READS.has(t.v)) throw new ScriptError(`"${t.v}" is given by the program and cannot be changed. Use another name.`, t.line)
    if (FUNCS.has(t.v)) throw new ScriptError(`"${t.v}" is the name of a function. Use another name.`, t.line)
    if (isParam) {
      if (slots.has(t.v)) throw new ScriptError(`"${t.v}" is already in use. Choose another name for this param.`, t.line)
      need('=')
      const def = literal(), more = eat(','), min = more ? literal() : Math.min(0, def * 2), max = more && eat(',') ? literal() : Math.max(1, def * 2)
      if (!(min < max)) throw new ScriptError('The lowest value must come before the highest.', t.line)
      params.push({ name: t.v, def: clamp(def, min, max), min, max })
      slot(t.v)
      return () => {}
    }
    const op = next()
    if (op.k !== 'op' || !['=', '+=', '-=', '*=', '/=', '%='].includes(op.v)) throw new ScriptError(`"=" is missing after "${t.v}".${WRITES.has(t.v) || slots.has(t.v) ? '' : nearest(t.v, WRITES)}`, t.line)
    if (op.v !== '=' && !slots.has(t.v)) throw new ScriptError(`"${t.v}" has no value yet.${nearest(t.v, slots.keys())}`, t.line)
    gap()
    // The name exists only after its line, so "a = a + 1" without an earlier value is reported.
    const v = expr(), s = slot(t.v), f = OPS[op.v[0]]
    return op.v === '=' ? (m) => { m[s] = v(m) } : (m) => { m[s] = f(m[s], v(m)) }
  }
  const body = block()
  if (is('}')) throw new ScriptError('This "}" has no "{".', peek().line)

  const size = slots.size, ins = INPUTS.map(([k]): [string, number] => [k, slots.get(k)!]), outs = OUTPUTS.map(([k, , d]): [string, number, Val] => [k, slots.get(k)!, d ?? '']), given = params.map((q): [Param, number] => [q, slots.get(q.name)!])
  return {
    params,
    run: (env, values) => {
      const m: Val[] = Array(size).fill(0)
      for (const [k, s] of ins) m[s] = env[k] ?? 0
      for (const [, s, d] of outs) m[s] = d
      for (const [q, s] of given) m[s] = valueOf(q, values)
      body(m)
      return Object.fromEntries(outs.map(([k, s, d]) => [k, typeof m[s] !== typeof d || (typeof m[s] === 'number' && !Number.isFinite(m[s])) ? d : m[s]]))
    },
  }
}
export const valueOf = (q: Param, values: Record<string, number>) => { const v = Object.hasOwn(values, q.name) ? values[q.name] : q.def; return Number.isFinite(v) ? clamp(v, q.min, q.max) : q.def }

const cache = new Map<string, Script | ScriptError>()
/** Reads the code once. Mistakes come back as a value, because the drawing goes on without the motion. */
export function compile(src: string): Script | ScriptError {
  let s = cache.get(src)
  if (!s) {
    try { s = build(src) } catch (e) { if (!(e instanceof ScriptError)) throw e; s = e }
    if (cache.size > 300) cache.clear()
    cache.set(src, s)
  }
  return s
}

export interface CodeCtx extends Ctx { size: number; length: number; time: number; beat: number; beats: number }
export function codeState(spec: CodeSpec, c: CodeCtx): Partial<UnitState> {
  const s = compile(spec.source)
  if (s instanceof ScriptError) return {}
  const t = c.t + spec.offset
  const o = s.run({ t, left: c.length - c.t, length: c.length, p: c.t / c.length, i: c.i, n: c.n, w: c.w, h: c.h, size: c.size, cx: c.cx, cy: c.cy, beat: c.beat, beats: c.beats, time: c.time, pi: Math.PI, tau: TAU }, spec.values) as Record<string, number>
  const q = clamp(o.squash, -20, 0.95), color = o.color as unknown as string
  return {
    dx: o.x, dy: o.y, sx: (o.scale * o.width) / (1 - q), sy: o.scale * o.height * (1 - q), rot: o.rotate, skew: o.slant, op: clamp(o.opacity, 0, 1), blur: Math.max(0, o.blur),
    // Letters stand on the baseline: 0.7 of the font size is their height above it.
    ox: (o.anchorx - 0.5) * c.w, oy: (o.anchory - 0.5) * c.size * (c.size === c.h ? 1 : 0.7), color: color || null,
  }
}

export interface CodeExample { id: string; name: string; unit: Unit; source: string }
export const EXAMPLES: CodeExample[] = [
  { id: 'bounce', name: 'Squash bounce', unit: 'char', source: `# Letters bounce and flatten when they land
param jump = 0.8, 0, 3
param speed = 1.3, 0.1, 4
param squish = 0.35, 0, 0.9
param delay = 0.07, 0, 0.5

phase = fract(t * speed - i * delay)
air = 4 * phase * (1 - phase)
y = -size * jump * air
squash = squish * (1 - smooth(0, 0.35, air)) - 0.12 * air
anchory = 1` },
  { id: 'dropin', name: 'Drop and squash', unit: 'char', source: `# Letters fall in, flatten, then spring back
param drop = 3, 0, 10
param fall = 0.35, 0.05, 2
param squish = 0.6, 0, 0.9
param delay = 0.06, 0, 0.5

s = t - i * delay
y = -size * drop * (1 - clamp(s / fall) ^ 2)
if s < fall {
  squash = -0.4 * clamp(s / fall)
} else {
  squash = squish * exp(-6 * (s - fall)) * cos((s - fall) * 22)
}
opacity = s > 0 ? 1 : 0
anchory = 1` },
  { id: 'jelly', name: 'Jelly', unit: 'char', source: `# Letters wobble like jelly after they appear
param wobble = 0.45, 0, 0.9
param speed = 2.5, 0.2, 10
param calm = 2.2, 0, 10
param delay = 0.05, 0, 0.5

s = max(0, t - i * delay)
scale = ease(clamp(s / 0.25), "easeOut")
squash = wobble * exp(-calm * s) * wave(s * speed)
slant = 12 * wobble * exp(-calm * s) * wave(s * speed * 0.7)
anchory = 1` },
  { id: 'dash', name: 'Dash in', unit: 'word', source: `# Words shoot in, stretched by their speed, and brake
param distance = 1200, -4000, 4000
param speed = 0.5, 0.05, 3
param stretch = 1.5, 0, 6
param delay = 0.12, 0, 1

s = clamp((t - i * delay) / speed)
x = -distance * (1 - ease(s, "power(out,4)"))
width = 1 + stretch * (1 - s) ^ 3 + 0.25 * wave(s) * s
height = 1 / sqrt(width)
slant = 25 * (1 - s) ^ 2
opacity = smooth(0, 0.15, s)` },
  { id: 'taffy', name: 'Taffy', unit: 'char', source: `# A wave pulls the letters tall and lets them go
param pull = 1.2, 0, 5
param speed = 0.5, 0, 4
param spread = 0.09, 0, 0.5

k = max(0, wave(t * speed - i * spread))
height = 1 + pull * k ^ 2
width = 1 - 0.25 * k
anchory = 1` },
  { id: 'kick', name: 'Beat squash', unit: 'word', source: `# Flattens on every marker, or twice a second without markers
param power = 0.4, 0, 0.9
param speed = 7, 1, 30

s = beat < 99 ? beat : fract(t * 2) / 2
squash = power * exp(-speed * s) * cos(s * 18)
anchory = 1` },
  { id: 'orbit', name: 'Loop the loop', unit: 'char', source: `# Letters fly one circle and return to their place
param radius = 1.2, 0, 5
param speed = 0.6, 0.05, 3
param delay = 0.05, 0, 0.5

k = ease(clamp((t - i * delay) * speed), "power(inOut,2)")
x = size * radius * sin(k * tau)
y = -size * radius * (1 - cos(k * tau))
rotate = 360 * k` },
  { id: 'path', name: 'Own keyframes', unit: 'layer', source: `# Keyframes as text: time, value, "easing to the next"
x = keys(t, 0, -700, "expoOut", 0.7, 0, "hold", 1.6, 0, "power(in,3)", 2.1, 900)
squash = keys(t, 0, -0.5, "easeOut", 0.5, 0.35, "elastic(out,3,5)", 1.4, 0)
rotate = keys(t, 0, -8, "back(out,3)", 0.8, 0)` },
]
export const codeOf = (e: { name: string; unit: Unit; source: string; values?: Record<string, number> }): CodeSpec => ({ name: e.name, unit: e.unit, source: e.source, values: { ...e.values }, offset: 0 })
export const NEW_CODE = `# Write what each letter does. t is the time in seconds.
param hop = 0.3, 0, 2

y = -size * hop * abs(wave(t - i * 0.05))
squash = 0.2 * wave(t * 2 - i * 0.1)
anchory = 1`
