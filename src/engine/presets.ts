import type { AnimSpec, FromState, LoopSpec, Unit } from './types'

/** How one unit (letter, word, line or layer) is displaced from its rest position. */
export interface UnitState {
  dx: number; dy: number; sx: number; sy: number; rot: number; skew: number; op: number; blur: number
  /** Hides everything outside the line box, so the unit can rise out of its baseline. */
  clip: boolean
  /** Visible part from the left, 0..1. */
  reveal: number
  /** Outline drawn so far, 0..1. The fill follows at the end. */
  draw: number
  /** Seed for a substitute letter, or 0 for the real one. */
  glyph: number
  color: string | null
  /** Point that turning and scaling leave in place, measured from the centre. */
  ox: number; oy: number
}
const REST: UnitState = { ox: 0, oy: 0, dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, skew: 0, op: 1, blur: 0, clip: false, reveal: 1, draw: 1, glyph: 0, color: null }

export interface Ctx {
  i: number; n: number; w: number; h: number
  /** Position of the unit's centre relative to the layer's centre. */
  cx: number; cy: number
  t: number
}

/** Stable pseudo-random number in 0..1. */
export function rand(a: number, b = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453
  return s - Math.floor(s)
}
const sr = (a: number, b: number) => rand(a, b) * 2 - 1
const fade = (p: number, by = 0.4) => Math.min(1, Math.max(0, p / by))

export interface InOutPreset {
  id: string; name: string; defaults: Pick<AnimSpec, 'unit' | 'duration' | 'stagger' | 'ease'>
  /** p runs from 0 (hidden) to 1 (at rest) and may overshoot. raw is the same without easing. */
  fn: (p: number, raw: number, c: Ctx) => Partial<UnitState>
}
const io = (id: string, name: string, unit: Unit, duration: number, stagger: number, ease: string, fn: InOutPreset['fn']): InOutPreset =>
  ({ id, name, defaults: { unit, duration, stagger, ease }, fn })

export const IN_OUT: InOutPreset[] = [
  io('fade', 'Fade', 'char', 0.5, 0.03, 'easeOut', (p) => ({ op: p })),
  io('type', 'Typewriter', 'char', 0.01, 0.06, 'hold', (_p, raw) => ({ op: raw >= 1 ? 1 : 0 })),
  io('rise', 'Mask rise', 'char', 0.7, 0.03, 'expoOut', (p, _r, c) => ({ dy: (1 - p) * c.h * 1.05, clip: true })),
  io('fall', 'Mask fall', 'char', 0.7, 0.03, 'expoOut', (p, _r, c) => ({ dy: (p - 1) * c.h * 1.05, clip: true })),
  io('up', 'Slide up', 'word', 0.6, 0.07, 'easeOut', (p, _r, c) => ({ dy: (1 - p) * c.h * 0.7, op: fade(p, 0.8) })),
  io('left', 'Slide left', 'line', 0.7, 0.1, 'expoOut', (p, _r, c) => ({ dx: (1 - p) * (c.w * 0.35 + c.h), op: fade(p, 0.8) })),
  io('right', 'Slide right', 'line', 0.7, 0.1, 'expoOut', (p, _r, c) => ({ dx: (p - 1) * (c.w * 0.35 + c.h), op: fade(p, 0.8) })),
  io('pop', 'Pop', 'char', 0.5, 0.04, 'backOut', (p, r) => ({ sx: p, sy: p, op: fade(r, 0.2) })),
  io('elastic', 'Elastic', 'char', 1, 0.05, 'elasticOut', (p, r) => ({ sx: p, sy: p, op: fade(r, 0.1) })),
  io('drop', 'Drop', 'char', 0.9, 0.05, 'bounceOut', (p, r, c) => ({ dy: (p - 1) * c.h * 2, op: fade(r, 0.15) })),
  io('slam', 'Slam', 'word', 0.35, 0.22, 'easeIn', (p, r) => ({ sx: 1 + (1 - p) * 3, sy: 1 + (1 - p) * 3, op: fade(r, 0.7), blur: (1 - p) * 8 })),
  io('blur', 'Focus', 'char', 0.8, 0.03, 'easeOut', (p) => ({ op: p, blur: (1 - p) * 24, sx: 1 + (1 - p) * 0.25, sy: 1 + (1 - p) * 0.25 })),
  io('flip', 'Flip', 'char', 0.6, 0.04, 'backOut', (p, r) => ({ sy: Math.max(0, Math.sin((p * Math.PI) / 2)), op: fade(r, 0.2) })),
  io('door', 'Door', 'char', 0.6, 0.04, 'easeOut', (p) => ({ sx: Math.max(0, Math.sin((p * Math.PI) / 2)), op: fade(p, 0.2) })),
  io('spin', 'Spin', 'char', 0.8, 0.04, 'backOut', (p, r) => ({ rot: (1 - p) * -180, sx: p, sy: p, op: fade(r, 0.2) })),
  io('swing', 'Swing in', 'word', 0.8, 0.08, 'backOut', (p, r, c) => ({ rot: (1 - p) * 35, dy: (1 - p) * c.h * 0.6, op: fade(r, 0.3) })),
  io('scatter', 'Scatter', 'char', 1, 0.02, 'expoOut', (p, _r, c) => ({
    dx: sr(c.i, 1) * c.h * 6 * (1 - p), dy: sr(c.i, 2) * c.h * 4 * (1 - p), rot: sr(c.i, 3) * 200 * (1 - p), op: fade(p, 0.6),
  })),
  io('spread', 'Spread', 'char', 1, 0, 'expoOut', (p, _r, c) => ({ dx: c.cx * (1 - p) * 1.2, op: p })),
  io('gather', 'Unfold', 'char', 0.9, 0, 'expoOut', (p, _r, c) => ({ dx: -c.cx * (1 - p), op: fade(p, 0.5) })),
  io('stretch', 'Stretch', 'char', 0.6, 0.04, 'backOut', (p, r, c) => ({ sy: 1 + (1 - p) * 2, sx: 1 - (1 - p) * 0.6, dy: (p - 1) * c.h, op: fade(r, 0.3) })),
  io('scramble', 'Decode', 'char', 0.7, 0.05, 'linear', (p, _r, c) => ({ op: p > 0 ? 1 : 0, glyph: p < 1 ? 1 + Math.floor(c.t * 24) + c.i * 31 : 0 })),
  io('glitch', 'Glitch', 'char', 0.6, 0.01, 'linear', (p, _r, c) => {
    if (p >= 1) return {}
    const f = Math.floor(c.t * 18)
    return { op: rand(c.i, f) < p + 0.15 && p > 0 ? 1 : 0, dx: sr(f, 5) * c.h * 0.5 * (1 - p), sx: 1 + rand(f, c.i) * (1 - p) }
  }),
  io('zipper', 'Zipper', 'char', 0.7, 0.03, 'expoOut', (p, _r, c) => ({ dy: (c.i % 2 ? 1 : -1) * (1 - p) * c.h * 1.2, op: fade(p, 0.6) })),
  io('roll', 'Roll in', 'char', 0.8, 0.04, 'backOut', (p, r, c) => ({ dx: (p - 1) * c.h * 1.2, rot: (p - 1) * 200, op: fade(r, 0.3) })),
  io('lean', 'Lean in', 'word', 0.8, 0.08, 'expoOut', (p, _r, c) => ({ dx: (p - 1) * c.h * 2.5, skew: (1 - p) * 50, op: fade(p, 0.5) })),
  io('squash', 'Squash in', 'char', 0.7, 0.04, 'elasticOut', (p, r, c) => ({ sx: 1 + (1 - p) * 1.2, sy: Math.max(0, p), oy: c.h * 0.35, op: fade(r, 0.1) })),
  io('vortex', 'Vortex', 'char', 1.1, 0.02, 'expoOut', (p, _r, c) => {
    const a = (1 - p) * Math.PI * 1.2, x = (c.cx * Math.cos(a) - c.cy * Math.sin(a)) * p, y = (c.cx * Math.sin(a) + c.cy * Math.cos(a)) * p
    return { dx: x - c.cx, dy: y - c.cy, rot: (a * 180) / Math.PI, sx: p, sy: p, op: fade(p, 0.4) }
  }),
  io('surf', 'Surf', 'char', 1.1, 0.04, 'easeOut', (p, r, c) => ({ dy: Math.sin((1 - p) * Math.PI * 2.5) * c.h * 0.7 * (1 - p), op: fade(r, 0.25) })),
  io('neon', 'Neon flicker', 'char', 0.9, 0.05, 'linear', (p, _r, c) => ({ op: p <= 0 ? 0 : rand(c.i, Math.floor(c.t * 20)) < p ** 1.5 ? 1 : 0.12 })),
  io('zoom', 'Zoom through', 'layer', 0.8, 0, 'expoOut', (p) => ({ sx: 1 + (1 - p) * 5, sy: 1 + (1 - p) * 5, op: fade(p, 0.7), blur: Math.max(0, 1 - p) * 20 })),
  io('wipe', 'Wipe', 'line', 0.7, 0.12, 'expoInOut', (p) => ({ reveal: p })),
  io('draw', 'Draw outline', 'char', 1.4, 0.06, 'easeInOut', (p) => ({ draw: p })),
]

export interface LoopPreset {
  id: string; name: string; defaults: Omit<LoopSpec, 'preset' | 'color'>
  /** ph is the phase in turns. life is the part of the layer that has passed, 0..1. a is the amount. */
  fn: (ph: number, a: number, c: Ctx, life: number, color: string) => Partial<UnitState>
}
const TAU = Math.PI * 2
const lp = (id: string, name: string, unit: Unit, speed: number, stagger: number, fn: LoopPreset['fn']): LoopPreset =>
  ({ id, name, defaults: { unit, speed, stagger, amount: 1 }, fn })

export const LOOPS: LoopPreset[] = [
  lp('wave', 'Wave', 'char', 0.8, 0.06, (ph, a, c) => ({ dy: Math.sin(ph * TAU) * c.h * 0.16 * a })),
  lp('float', 'Float', 'layer', 0.3, 0, (ph, a, c) => ({ dy: Math.sin(ph * TAU) * c.h * 0.08 * a, rot: Math.sin(ph * TAU * 0.7) * 1.2 * a })),
  lp('pulse', 'Pulse', 'layer', 1, 0, (ph, a) => ({ sx: 1 + Math.sin(ph * TAU) * 0.06 * a, sy: 1 + Math.sin(ph * TAU) * 0.06 * a })),
  lp('beat', 'Beat', 'word', 2, 0, (ph, a) => {
    const k = 1 + 0.22 * a * Math.exp(-5 * (ph - Math.floor(ph)))
    return { sx: k, sy: k }
  }),
  lp('shake', 'Shake', 'layer', 14, 0, (ph, a, c) => ({ dx: sr(Math.floor(ph), 1) * c.h * 0.05 * a, dy: sr(Math.floor(ph), 2) * c.h * 0.05 * a, rot: sr(Math.floor(ph), 3) * a })),
  lp('boil', 'Boil', 'char', 8, 0, (ph, a, c) => ({
    dx: sr(c.i, Math.floor(ph)) * c.h * 0.03 * a, dy: sr(c.i + 50, Math.floor(ph)) * c.h * 0.03 * a, rot: sr(c.i + 99, Math.floor(ph)) * 4 * a,
  })),
  lp('sway', 'Sway', 'char', 0.6, 0.05, (ph, a) => ({ rot: Math.sin(ph * TAU) * 12 * a })),
  lp('turn', 'Turn', 'char', 0.4, 0.05, (ph, a) => ({ sx: 1 - a + a * Math.cos(ph * TAU) })),
  lp('jump', 'Jump', 'char', 0.8, 0.08, (ph, a, c) => {
    const q = (ph - Math.floor(ph)) * 2.5
    return { dy: q < 1 ? -Math.sin(q * Math.PI) * c.h * 0.4 * a : 0 }
  }),
  lp('jelly', 'Jelly', 'char', 1.2, 0.08, (ph, a, c) => { const k = Math.sin(ph * TAU) * 0.14 * a; return { sx: 1 + k, sy: 1 - k, oy: c.h * 0.35 } }),
  lp('breathe', 'Breathe', 'char', 0.35, 0, (ph, a, c) => ({ dx: c.cx * 0.1 * a * (0.5 - 0.5 * Math.cos(ph * TAU)) })),
  lp('ripple', 'Ripple', 'char', 0.8, 0, (ph, a, c) => { const k = 1 + 0.25 * a * Math.max(0, Math.sin((ph - Math.abs(c.cx) / (c.h * 4)) * TAU)); return { sx: k, sy: k } }),
  lp('heart', 'Heartbeat', 'layer', 1.1, 0, (ph, a) => { const q = ph - Math.floor(ph), k = 1 + a * (0.14 * Math.exp(-(((q - 0.1) / 0.06) ** 2)) + 0.09 * Math.exp(-(((q - 0.32) / 0.07) ** 2))); return { sx: k, sy: k } }),
  lp('hang', 'Pendulum', 'word', 0.5, 0.1, (ph, a, c) => ({ rot: Math.sin(ph * TAU) * 9 * a, oy: -c.h * 0.5 })),
  lp('slot', 'Slot roll', 'char', 0.4, 0.05, (ph, _a, c) => {
    const q = (ph - Math.floor(ph)) / 0.3
    return q >= 1 ? {} : { dy: (q < 0.5 ? -(q ** 2) * 4.2 : (1 - q) ** 2 * 4.2) * c.h, clip: true }
  }),
  lp('twitch', 'Twitch', 'line', 6, 0, (ph, a, c) => { const f = Math.floor(ph); return rand(f, 11) < 0.7 ? {} : { dx: sr(f, 12) * c.h * 0.18 * a, skew: sr(f, 13) * 14 * a } }),
  lp('flicker', 'Flicker', 'char', 12, 0, (ph, a, c) => ({ op: rand(c.i, Math.floor(ph)) < 0.14 * a ? 0.15 : 1 })),
  lp('blink', 'Blink', 'layer', 1.5, 0, (ph) => ({ op: ph - Math.floor(ph) < 0.5 ? 1 : 0 })),
  lp('rainbow', 'Rainbow', 'char', 0.3, 0.04, (ph) => ({ color: `hsl(${(((ph % 1) + 1) % 1) * 360} 90% 62%)` })),
  lp('karaoke', 'Karaoke', 'char', 1, 0, (_ph, _a, c, life, color) => ({ color: c.i / c.n < life ? color : null })),
]

export const inOutPreset = (id: string) => IN_OUT.find((p) => p.id === id)
export const loopPreset = (id: string) => LOOPS.find((p) => p.id === id)
export const CUSTOM_FROM: FromState = { x: 0, y: 80, scale: 0.6, rotation: 0, opacity: 0, blur: 0, clip: false }
export const makeAnim = (id: string): AnimSpec => id === 'custom'
  ? { preset: id, order: 'forward', amount: 1, from: { ...CUSTOM_FROM }, unit: 'char', duration: 0.6, stagger: 0.04, ease: 'easeOut' }
  : { preset: id, order: 'forward', amount: 1, from: null, ...inOutPreset(id)!.defaults }

/** State of a unit during an entrance or exit. p is the eased progress, raw the same without easing. */
export function animState(s: AnimSpec, p: number, raw: number, c: Ctx): Partial<UnitState> {
  const f = s.from, a = s.amount
  if (s.preset === 'custom' && f) {
    const k = (1 - p) * a, size = 1 + (f.scale - 1) * k
    return { dx: f.x * k, dy: f.y * k, sx: size, sy: size, rot: f.rotation * k, op: f.opacity + (1 - f.opacity) * Math.min(1, Math.max(0, p)), blur: Math.max(0, f.blur * k), clip: f.clip }
  }
  const u = inOutPreset(s.preset)?.fn(p, raw, c) ?? {}
  if (a === 1) return u
  const about1 = (v: number | undefined) => (v === undefined ? 1 : 1 + (v - 1) * a)
  return { ...u, dx: (u.dx ?? 0) * a, dy: (u.dy ?? 0) * a, rot: (u.rot ?? 0) * a, blur: Math.max(0, (u.blur ?? 0) * a), sx: about1(u.sx), sy: about1(u.sy) }
}
export const makeLoop = (id: string): LoopSpec => ({ preset: id, color: '#ffd23f', ...loopPreset(id)!.defaults })

/** Position in the stagger sequence of unit i of n. */
export function rank(order: AnimSpec['order'], i: number, n: number): number {
  if (order === 'reverse') return n - 1 - i
  if (order === 'center') return Math.abs(i - (n - 1) / 2) * 2
  if (order === 'random') {
    const me = rand(i, 9)
    let r = 0
    for (let k = 0; k < n; k++) if (rand(k, 9) < me) r++
    return r
  }
  return i
}

export const specLength = (s: AnimSpec | null, n: number) => (s ? s.duration + s.stagger * Math.max(0, n - 1) : 0)

/** Unit progress before easing: 0 hidden, 1 at rest. `squeeze` shortens animations that do not fit in the layer. */
export function progress(spec: AnimSpec, phase: 'in' | 'out', i: number, n: number, t: number, length: number, squeeze: number): number {
  const at = rank(spec.order, i, n) * spec.stagger * squeeze
  const dur = Math.max(1e-4, spec.duration * squeeze)
  const t0 = phase === 'in' ? at : length - specLength(spec, n) * squeeze + at
  const p = Math.min(1, Math.max(0, (t - t0) / dur))
  return phase === 'in' ? p : 1 - p
}

export const state = (part: Partial<UnitState>): UnitState => ({ ...REST, ...part })
