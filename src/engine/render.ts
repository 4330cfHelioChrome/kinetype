import { drawOrder, poseOf, viewAt, type View } from './camera'
import { curveOf, lifted, type Curve, type Spot } from './curve'
import { easing } from './easing'
import { propAt, still } from './keyframes'
import { filterOf, hasInk, isPicture, isSound } from './clip'
import { animState, loopPreset, progress, rand, specLength, state, type Ctx, type UnitState } from './presets'
import { codeState } from './script'
import { mixColor, mixPaint } from './color'
import { drawLook, drawPattern } from './look'
import { closed, perimeter, shapePath, trimDash } from './shapes'
import { beatsOf } from './tempo'
import { shown } from './text'
import type { AnimSpec, ImageLayer, Layer, Paint, Project, TextLayer, Unit, VideoLayer } from './types'

type C2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Images = Map<string, CanvasImageSource>
export interface Box { x: number; y: number; w: number; h: number }
type Index = Record<Unit, number>
interface Run { text: string; x: number; y: number; w: number; idx: Index; accent: boolean }
export interface Layout { runs: Record<Unit, Run[]>; groups: Record<Unit, Box[]>; accents: boolean }

const RANK: Unit[] = ['char', 'word', 'line', 'layer']
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export const graphemes = (s: string) => Array.from(segmenter.segment(s), (g) => g.segment)

export const fontOf = (l: TextLayer) => `${l.italic ? 'italic ' : ''}${l.weight} ${l.size}px "${l.font}", "Noto Sans KR", sans-serif`

/** Splits "a *b* c" into the plain text and a flag per character for the accented part. */
export function parseAccents(line: string, on: boolean): { text: string; mark: boolean[] } {
  let text = ''
  const mark: boolean[] = []
  const add = (s: string, m: boolean) => { text += s; for (let i = 0; i < s.length; i++) mark.push(m) }
  let at = 0
  if (on) for (const m of line.matchAll(/\*([^*\n]+)\*/g)) { add(line.slice(at, m.index), false); add(m[1], true); at = m.index + m[0].length }
  add(line.slice(at), false)
  return { text, mark }
}

let layouts = new Map<string, Layout>()
export const clearLayouts = () => { layouts = new Map() }

function layoutText(ctx: C2D, l: TextLayer, tracking: number): Layout {
  const key = [l.text, l.font, l.size, l.weight, l.italic, l.align, l.lineHeight, tracking, l.accent !== null, !!l.counter].join('|')
  const hit = layouts.get(key)
  if (hit) return hit
  if (layouts.size > 400) layouts.clear()
  ctx.save()
  ctx.font = fontOf(l)
  ctx.letterSpacing = `${tracking}px`
  // While a number runs, every digit gets the room of a zero, so the text does not tremble.
  const width = (s: string) => (s ? ctx.measureText(l.counter ? s.replace(/\d/g, '0') : s).width : 0)
  const parsed = l.text.split('\n').map((s) => parseAccents(s, l.accent !== null)), lines = parsed.map((q) => q.text)
  const lh = l.size * l.lineHeight
  const widths = lines.map((s) => Math.max(0, width(s) - (s ? tracking : 0)))
  const W = Math.max(1, ...widths), H = lh * lines.length
  // The layer's origin is the edge the text is aligned to, so that edge stays put when the text changes.
  const left = l.align === 'left' ? 0 : l.align === 'right' ? -W : -W / 2
  const out: Layout = { runs: { char: [], word: [], line: [], layer: [] }, groups: { char: [], word: [], line: [], layer: [{ x: left, y: -H / 2, w: W, h: H }] }, accents: parsed.some((q) => q.mark.includes(true)) }
  lines.forEach((line, li) => {
    const x0 = l.align === 'left' ? 0 : l.align === 'right' ? -widths[li] : -widths[li] / 2
    const top = -H / 2 + li * lh, y = top + lh / 2 + l.size * 0.35
    out.groups.line.push({ x: x0, y: top, w: widths[li], h: lh })
    const add = (unit: 'char' | 'word', text: string, before: string) => {
      const x = x0 + width(before), w = Math.max(1, width(before + text) - width(before) - tracking)
      const idx = { char: out.groups.char.length, word: out.groups.word.length, line: li, layer: 0 }
      if (unit === 'char') idx.word = wordAt
      out.groups[unit].push({ x, y: top, w, h: lh })
      out.runs[unit].push({ text, x, y, w, idx, accent: !!parsed[li].mark[before.length] })
    }
    let wordAt = 0, before = ''
    for (const part of line.split(/(\s+)/)) {
      if (part.trim()) {
        wordAt = out.groups.word.length
        let b = before
        for (const g of graphemes(part)) { add('char', g, b); b += g }
        add('word', part, before)
      }
      before += part
    }
    const run = { text: line, x: x0, y, w: widths[li], idx: { char: 0, word: 0, line: li, layer: 0 }, accent: false }
    out.runs.line.push(run)
    out.runs.layer.push(run)
  })
  ctx.restore()
  layouts.set(key, out)
  return out
}

export const layoutOf = (l: TextLayer) => layoutText(measureCtx(), shown(l, l.end - l.start), l.props.tracking)
function measureCtx(): C2D {
  scratch ??= new OffscreenCanvas(1, 1).getContext('2d')!
  return scratch
}
let scratch: C2D | null = null

/** The curve of a text layer at time t of the layer, moved by "along". Null for straight text. */
export function curveAt(l: TextLayer, t: number): Curve | null {
  l = still(l, t)
  if (!l.path) return null
  const c = curveOf(l.path, propAt(l, 'bend', t), layoutText(measureCtx(), shown(l, t), propAt(l, 'tracking', t)).groups.layer[0].w, l.align), along = propAt(l, 'along', t)
  return lifted(along ? { ...c, at: (s) => c.at(s + along) } : c, l.path.lift)
}
/** Bounds of all letters after they were placed on the curve. */
function curvedBox({ groups }: Layout, curve: Curve): Box {
  if (!groups.char.length) return groups.layer[0]
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const g of groups.char) {
    const f = curve.at(g.x + g.w / 2), cos = Math.cos(f.a), sin = Math.sin(f.a)
    for (const [x, y] of [[-g.w / 2, g.y], [g.w / 2, g.y], [-g.w / 2, g.y + g.h], [g.w / 2, g.y + g.h]]) {
      const px = f.x + x * cos - y * sin, py = f.y + x * sin + y * cos
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py)
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Where each letter rests, for picking them one by one. `spot` is its place on a curve. */
export function letterBoxes(l: TextLayer, t: number): (Box & { spot: Spot | null })[] {
  l = still(l, t)
  const { groups } = layoutText(measureCtx(), shown(l, t), propAt(l, 'tracking', t)), curve = curveAt(l, t)
  return groups.char.map((g) => ({ ...g, spot: curve && curve.at(g.x + g.w / 2) }))
}

/** Bounds of the content before any transform. */
function contentBox(l: Layer, t: number): Box {
  if (l.type === 'text') {
    const layout = layoutText(measureCtx(), shown(l, t), propAt(l, 'tracking', t)), curve = curveAt(l, t)
    return curve ? curvedBox(layout, curve) : layout.groups.layer[0]
  }
  return { x: -l.w / 2, y: -l.h / 2, w: l.w, h: l.h }
}
/** Bounds of the layer's content around its own origin, stretched, but before it is scaled, turned and moved. */
export function layerBox(l: Layer, t = 0): Box {
  l = still(l, t)
  const b = contentBox(l, t), sx = propAt(l, 'sx', t), sy = propAt(l, 'sy', t)
  return sx === 1 && sy === 1 ? b : { x: sx < 0 ? (b.x + b.w) * sx : b.x * sx, y: sy < 0 ? (b.y + b.h) * sy : b.y * sy, w: b.w * Math.abs(sx), h: b.h * Math.abs(sy) }
}

function gradient(ctx: C2D, p: Paint, b: Box) {
  const a = (p.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), x = b.x + b.w / 2, y = b.y + b.h / 2
  const r = p.kind === 'radial' ? Math.hypot(b.w, b.h) / 2 : (Math.abs(dx) * b.w + Math.abs(dy) * b.h) / 2
  const g = p.kind === 'radial' ? ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r)) : p.kind === 'conic' ? ctx.createConicGradient(a, x, y) : ctx.createLinearGradient(x - dx * r, y - dy * r, x + dx * r, y + dy * r)
  g.addColorStop(0, p.color)
  for (const s of [...(p.mid ?? [])].sort((q, w) => q.at - w.at)) g.addColorStop(Math.min(1, Math.max(0, s.at)), s.color)
  g.addColorStop(1, p.color2 ?? p.color)
  return g
}
const paint = (ctx: C2D, p: Paint, b: Box) => (p.color2 ? gradient(ctx, p, b) : p.color)

interface Mod { unit: Unit; states: UnitState[] }

function modsOf(l: Layer, t: number, groups: Record<Unit, Box[]>, markers: number[]): Mod[] {
  const length = l.end - l.start
  const count = (u: Unit) => groups[u].length
  const specs = (['in', 'out'] as const).flatMap((phase) => [l[phase], ...l.more.flatMap((m) => (m.phase === phase ? [m.spec as AnimSpec] : []))].flatMap((spec) => (spec ? [{ phase, spec }] : [])))
  // Motions of the same phase run side by side, so the longest one counts.
  const longest = (p: string) => Math.max(0, ...specs.flatMap(({ phase, spec }) => (phase === p ? [(spec.delay ?? 0) + specLength(spec, count(spec.unit))] : [])))
  const total = longest('in') + longest('out'), squeeze = total > length ? length / total : 1
  const whole = groups.layer[0]
  const each = (unit: Unit, fn: (c: Ctx) => Partial<UnitState>): Mod => ({
    unit,
    states: groups[unit].map((g, i) => state(fn({
      i, n: groups[unit].length, w: g.w, h: g.h, t, cx: g.x + g.w / 2 - whole.x - whole.w / 2, cy: g.y + g.h / 2 - whole.y - whole.h / 2,
    }))),
  })
  const mods: Mod[] = []
  if (l.type === 'text' && Object.keys(l.bits).length) mods.push({ unit: 'char', states: groups.char.map((_, i) => { const b = l.bits[i]; return state(b ? { dx: b.x, dy: b.y, rot: b.rotation, sx: b.scale, sy: b.scale, op: b.opacity, color: b.color } : {}) }) })
  for (const { phase, spec } of specs) {
    const ease = easing(spec.ease), late = (spec.delay ?? 0) * squeeze * (phase === 'in' ? -1 : 1)
    const mod = each(spec.unit, (c) => {
      const raw = progress(spec, phase, c.i, c.n, t + late, length, squeeze)
      return raw >= 1 ? {} : animState(spec, ease(raw), raw, c)
    })
    mods.push(mod)
  }
  for (const loop of [l.loop, ...l.more.map((m) => (m.phase === 'loop' ? m.spec : null))]) {
    const lpDef = loop && loopPreset(loop.preset)
    if (loop && lpDef) mods.push(each(loop.unit, (c) => lpDef.fn(t * loop.speed - c.i * loop.stagger, loop.amount, c, (t / length) * loop.speed, loop.color)))
  }
  if (l.code) {
    const code = l.code, time = l.start + t, beats = markers.filter((m) => m <= time + 1e-6).length, beat = beats ? time - markers[beats - 1] : 99
    mods.push(each(code.unit, (c) => codeState(code, { ...c, size: l.type === 'text' ? l.size : c.h, length, time, beat, beats })))
  }
  return mods
}

const LATIN = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$+=/<>'
function substitute(ch: string, seed: number): string {
  if (/[\uac00-\ud7a3]/.test(ch)) return String.fromCharCode(0xac00 + Math.floor(rand(seed, 3) * 11172))
  return LATIN[Math.floor(rand(seed, 3) * LATIN.length)]
}

/** What is needed to move letters that sit on a curve. */
interface Bent { curve: Curve; box: Box }
/** Makes the straight layout around `cx` land at a spot of the curve; `back` undoes it. */
const enter = (ctx: C2D, f: Spot, cx: number) => { ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.translate(-cx, 0) }
const back = (ctx: C2D, f: Spot, cx: number) => { ctx.translate(cx, 0); ctx.rotate(-f.a); ctx.translate(-f.x, -f.y) }

const slant = (deg: number) => -Math.tan((Math.min(80, Math.max(-80, deg)) * Math.PI) / 180)
/** Moves, turns, slants and stretches what is drawn next around a point of the box. */
function place(ctx: C2D, s: UnitState, b: Box) {
  const x = b.x + b.w / 2 + s.ox, y = b.y + b.h / 2 + s.oy
  ctx.translate(x + s.dx, y + s.dy)
  if (s.rot) ctx.rotate((s.rot * Math.PI) / 180)
  if (s.skew) ctx.transform(1, 0, slant(s.skew), 1, 0, 0)
  ctx.scale(s.sx, s.sy)
  ctx.translate(-x, -y)
}

/** Applies each modifier around the centre of its unit. Returns false when nothing would be visible. */
function applyMods(ctx: C2D, mods: Mod[], idx: Index, groups: Record<Unit, Box[]>, px: number, blur: number, bent: Bent | null = null) {
  let color: string | null = null, draw = 1, glyph = 0, sharp = blur
  for (const m of mods) {
    const s = m.states[idx[m.unit]], g = groups[m.unit][idx[m.unit]]
    if (!s || s.op <= 0 || s.reveal <= 0 || s.sx === 0 || s.sy === 0 || s.draw <= 0) return null
    ctx.globalAlpha *= Math.min(1, s.op)
    if (bent) {
      const c = groups.char[idx.char], masked = s.clip || s.reveal < 1
      // Masks and letter moves follow the direction of the letter, word moves that of the word. Lines and whole texts move as one piece.
      const own = masked || m.unit === 'char' ? c : m.unit === 'word' ? g : null, cx = own ? own.x + own.w / 2 : 0
      const spot = own ? bent.curve.at(cx) : { x: 0, y: 0, a: 0 }, pivot = own ?? bent.box
      enter(ctx, spot, cx)
      if (masked) {
        const pad = c.h * 0.5, seen = s.reveal < 1 ? Math.min(1, Math.max(0, (g.x + g.w * s.reveal - c.x) / c.w)) : 1
        if (seen <= 0) return null
        ctx.beginPath()
        ctx.rect(c.x - pad, s.clip ? c.y : c.y - pad, seen < 1 ? pad + c.w * seen : c.w + pad * 2, s.clip ? c.h : c.h + pad * 2)
        ctx.clip()
      }
      place(ctx, s, pivot)
      back(ctx, spot, cx)
      sharp += s.blur
      color = s.color ?? color
      draw = Math.min(draw, s.draw)
      glyph = s.glyph || glyph
      continue
    }
    const pad = g.h * 0.5
    if (s.clip) { ctx.beginPath(); ctx.rect(g.x - pad, g.y, g.w + pad * 2, g.h); ctx.clip() }
    if (s.reveal < 1) { ctx.beginPath(); ctx.rect(g.x - pad, g.y - pad, pad * 2 * s.reveal + g.w * s.reveal, g.h + pad * 2); ctx.clip() }
    if (s.dx || s.dy || s.rot || s.skew || s.sx !== 1 || s.sy !== 1) place(ctx, s, g)
    sharp += s.blur
    color = s.color ?? color
    draw = Math.min(draw, s.draw)
    glyph = s.glyph || glyph
  }
  if (sharp > 0.05) ctx.filter = `blur(${sharp * px}px)`
  return { color, draw, glyph }
}

/** One drawing of a layer. Effects draw it several times: sides, colored doubles, copies. */
interface Pass {
  part: 'ink' | 'marks'
  /** One color for everything, or null for the layer's own. */
  ink: string | null
  dx: number; dy: number
  shadow: boolean
  /** Number of drawings that lie on top of each other, so that a half-transparent letter does not become solid. */
  over: number
}
const PLAIN: Pass = { part: 'ink', ink: null, dx: 0, dy: 0, shadow: true, over: 1 }

function drawMarks(ctx: C2D, l: TextLayer, t: number, { runs, groups }: Layout, mods: Mod[], blend: (c: string) => string) {
  const m = l.mark!, u = l.size, out = l.out ? Math.min(m.grow, (l.end - l.start) / 3) : 0, left = l.end - l.start - t
  const boxes: { b: Box; line: number }[] = []
  if (m.words) {
    // Neighbouring accent words of a line share one mark.
    let last = -2
    for (const r of runs.word) {
      if (!r.accent) continue
      const g = groups.word[r.idx.word], prev = boxes.at(-1)
      if (prev && prev.line === r.idx.line && last === r.idx.word - 1) prev.b.w = g.x + g.w - prev.b.x
      else boxes.push({ b: { ...g }, line: r.idx.line })
      last = r.idx.word
    }
  } else if (m.kind === 'box' || m.kind === 'circle') boxes.push({ b: groups.layer[0], line: 0 })
  else groups.line.forEach((b, line) => { if (b.w > 0) boxes.push({ b, line }) })
  const ease = easing('power(inOut,3)')
  boxes.forEach(({ b, line }, i) => {
    const p = ease(Math.min(1, Math.max(0, m.grow > 0 ? (t - m.delay - i * m.grow * 0.5) / m.grow : t >= m.delay ? 1 : 0))), q = out > 0 ? ease(Math.min(1, Math.max(0, left / out))) : 1
    if (p <= 0 || q <= 0) return
    ctx.save()
    const s = applyMods(ctx, mods.filter((x) => x.unit === 'line' || x.unit === 'layer'), { char: 0, word: 0, line, layer: 0 }, groups, 0, 0)
    if (s) {
      const mid = b.y + b.h / 2, x = b.x - m.pad, w = b.w + m.pad * 2
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = ctx.strokeStyle = blend(m.color)
      ctx.beginPath()
      if (m.kind === 'circle') {
        // Not quite closed and a little turned, as if drawn by hand.
        ctx.lineWidth = Math.max(1, m.size * u)
        ctx.lineCap = 'round'
        const from = -Math.PI * 0.62 + (1 - q) * Math.PI * 2.08, to = -Math.PI * 0.62 + Math.PI * 2.08 * p
        if (to > from) { ctx.ellipse(b.x + b.w / 2, mid, w / 2 + u * 0.1, b.h / 2 + m.pad * 0.6, -0.03, from, to); ctx.stroke() }
      } else {
        const flat = m.kind === 'underline' || m.kind === 'strike', h = m.kind === 'box' ? b.h * m.size + m.pad * 1.2 : Math.max(1, m.size * u)
        const y = m.kind === 'underline' ? mid + u * 0.35 + u * 0.1 : m.kind === 'strike' ? mid + u * 0.08 - h / 2 : mid - h / 2 - (m.kind === 'highlight' ? u * 0.01 : 0)
        ctx.roundRect(x + w * (1 - q), y, Math.max(0, w * (p + q - 1)), h, Math.min(flat ? Math.max(m.radius, 0) : m.radius, h / 2))
        ctx.fill()
      }
    }
    ctx.restore()
  })
}

const sharpen = (old: string, more: string) => (old && old !== 'none' ? `${old} ${more}` : more)
/** Draws the part that is not cut off, with round corners if there are any. */
function drawPicture(ctx: C2D, img: CanvasImageSource, l: ImageLayer | VideoLayer, b: Box) {
  const any = img as { naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number; width: number; height: number }
  const w = any.naturalWidth || any.videoWidth || any.width, h = any.naturalHeight || any.videoHeight || any.height, c = l.crop
  if ((!c && !(l.radius > 0)) || !w || !h) { ctx.drawImage(img, b.x, b.y, b.w, b.h); return }
  const x = (c?.l ?? 0) * w, y = (c?.t ?? 0) * h, sw = w - x - (c?.r ?? 0) * w, sh = h - y - (c?.b ?? 0) * h
  if (!(l.radius > 0)) { ctx.drawImage(img, x, y, sw, sh, b.x, b.y, b.w, b.h); return }
  // As a pattern and not with a clip, which would cut off the shadow.
  const fill = ctx.createPattern(img, 'no-repeat')
  if (!fill) return
  fill.setTransform(new DOMMatrix([b.w / sw, 0, 0, b.h / sh, b.x - (x * b.w) / sw, b.y - (y * b.h) / sh]))
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(l.radius, b.w / 2, b.h / 2))
  ctx.fill()
}

function drawPass(ctx: C2D, l: Layer, time: number, project: Project, screen: number, images: Images, view: View, pass: Pass, copy: number) {
  const t = time - l.start
  const pose = poseOf(project, l, time, view), opacity = propAt(l, 'opacity', t) * (pose?.alpha ?? 0)
  if (!pose || opacity <= 0 || pose.s === 0) return
  // Blur and shadow do not follow the canvas transform, so the camera's enlargement is applied by hand.
  const px = screen * pose.cam, skew = propAt(l, 'skew', t), sx = propAt(l, 'sx', t), sy = propAt(l, 'sy', t)
  if (!sx || !sy) return
  const c = l.copies, fx = propAt(l, 'fx', t), hollow = copy > 0 && !!c?.outline
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.rotate((pose.r * Math.PI) / 180)
  ctx.scale(pose.s, pose.s)
  ctx.globalAlpha = Math.min(1, opacity)
  if (c) {
    ctx.translate(c.x * copy * fx, c.y * copy * fx)
    ctx.rotate((c.rotation * copy * fx * Math.PI) / 180)
    ctx.translate(0, -c.radius * fx)
    const k = c.scale ** copy
    ctx.scale(k, k)
    ctx.globalAlpha *= Math.min(1, Math.max(0, c.fade)) ** copy
  }
  ctx.translate(pass.dx, pass.dy)
  if (skew) ctx.transform(1, 0, slant(skew), 1, 0, 0)
  ctx.scale(sx, sy)
  ctx.lineJoin = 'round'
  if (l.shadow && pass.shadow) {
    ctx.shadowColor = l.shadow.color
    ctx.shadowBlur = l.shadow.blur * px
    ctx.shadowOffsetX = l.shadow.x * px
    ctx.shadowOffsetY = l.shadow.y * px
  }
  const blur = Math.max(0, propAt(l, 'blur', t)) + pose.blur / pose.cam
  const mix = Math.min(1, Math.max(0, propAt(l, 'mix', t))), far = c?.color ? copy / Math.max(1, Math.round(c.count) - 1) : 0
  const blend = (color: string) => { const a = mixColor(color, l.tint, mix); return far ? mixColor(a, c!.color!, far) : a }

  /** Fill and stroke with support for the self-drawing outline. `trim` is what a shape does with its line. */
  const ink = (box: Box, base: Paint | null, strokeColor: string, width: number, length: number, color: string | null, draw: number, op: (kind: 'fill' | 'stroke') => void, trim?: () => boolean, half?: 'fill' | 'stroke') => {
    if (pass.over > 1) ctx.globalAlpha = 1 - (1 - ctx.globalAlpha) ** (1 / pass.over)
    const own = color ? blend(color) : base ? paint(ctx, far ? mixPaint(mixPaint(base, l.tint, mix), c!.color!, far) : mixPaint(base, l.tint, mix), box) : null
    // Layers without a fill show their color in the outline.
    let fill = own && (pass.ink ?? own), stroke: string | CanvasGradient = pass.ink ?? (own ? strokeColor : blend(strokeColor)), strokeWidth = width
    if (hollow) { stroke = fill ?? stroke; strokeWidth = Math.max(width, box.h * 0.012, 2); fill = null }
    if (draw < 1) {
      if (half === 'fill') return
      ctx.save()
      ctx.strokeStyle = strokeWidth > 0 ? stroke : fill ?? stroke
      ctx.lineWidth = strokeWidth > 0 ? strokeWidth : Math.max(1.5, box.h * 0.012)
      ctx.setLineDash([length * draw, length])
      op('stroke')
      ctx.restore()
      const rest = Math.max(0, (draw - 0.7) / 0.3)
      if (!rest || !fill) return
      ctx.globalAlpha *= rest
      ctx.fillStyle = fill
      op('fill')
      return
    }
    const line = () => { if (strokeWidth <= 0) return; ctx.save(); ctx.strokeStyle = stroke; ctx.lineWidth = strokeWidth; if (!trim || trim()) op('stroke'); ctx.restore() }
    // The line of text sits outside the letters, that of a shape on its edge where a trimmed line must stay whole.
    if (!trim && half !== 'fill') line()
    if (fill && half !== 'stroke') { ctx.fillStyle = fill; op('fill') }
    if (trim) line()
  }

  if (l.type === 'text') {
    const tracking = propAt(l, 'tracking', t), now = shown(l, t)
    const layout = layoutText(ctx, now, tracking), { runs, groups, accents } = layout
    const mods = modsOf(l, t, groups, beatsOf(project))
    const curve = curveAt(l, t), bent = curve && { curve, box: curvedBox(layout, curve) }
    if (pass.part === 'marks') { if (l.mark && !curve && !hollow) drawMarks(ctx, l, t, layout, mods, blend); ctx.restore(); return }
    const finest = accents || curve || l.counter ? 'char' : RANK.find((u) => mods.some((m) => m.unit === u)) ?? 'line'
    ctx.font = fontOf(l)
    ctx.letterSpacing = `${tracking}px`
    // Thick outlines of separate letters would cover their neighbours, so all outlines come before all letters.
    const halves = l.strokeWidth > 0 && l.fill && !hollow && !pass.ink && finest !== 'line' ? ['stroke', 'fill'] as const : [undefined]
    for (const half of halves) for (const r of runs[finest]) {
      ctx.save()
      if (half === 'fill') ctx.shadowColor = 'transparent'
      const s = applyMods(ctx, mods, r.idx, groups, px, blur, bent)
      if (s) {
        if (curve) enter(ctx, curve.at(r.x + r.w / 2), r.x + r.w / 2)
        const own = l.bits[r.idx.char]?.font
        if (finest === 'char' && own) ctx.font = fontOf({ ...l, font: own })
        const text = s.glyph ? graphemes(r.text).map((c, i) => (c.trim() ? substitute(c, s.glyph + i) : c)).join('') : r.text
        const x = s.glyph || (finest === 'char' && own) || (l.counter && /\d/.test(text)) ? r.x + (r.w + tracking - ctx.measureText(text).width) / 2 : r.x
        // The stroke sits outside the letters: it is drawn at double width and the fill covers the inner half.
        ink(groups.layer[0], l.fill, l.stroke, l.strokeWidth * (hollow ? 1 : 2), l.size * 5, s.color ?? (r.accent ? l.accent : null), s.draw, (k) => (k === 'fill' ? ctx.fillText(text, x, r.y) : ctx.strokeText(text, x, r.y)), undefined, half)
      }
      ctx.restore()
    }
  } else {
    const box = contentBox(l, t)
    const groups = { char: [box], word: [box], line: [box], layer: [box] }
    const s = applyMods(ctx, modsOf(l, t, groups, beatsOf(project)), { char: 0, word: 0, line: 0, layer: 0 }, groups, px, blur)
    if (s && isPicture(l)) {
      // Every clip has its own picture, because two pieces of a video show different moments of the same file.
      const img = images.get(l.type === 'video' ? l.id : l.asset), filter = filterOf(l.adjust)
      if (filter) ctx.filter = sharpen(ctx.filter, filter)
      if (img) drawPicture(ctx, img, l, box)
      if (img && l.type === 'video' && mix > 0) { ctx.filter = 'none'; ctx.shadowColor = 'transparent'; ctx.globalAlpha *= mix; ctx.fillStyle = l.tint; ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, l.radius); ctx.fill() }
    } else if (s && l.type === 'shape') {
      const length = perimeter(l)
      shapePath(ctx, l)
      if (l.round) ctx.lineCap = 'round'
      ink(box, l.shape === 'line' ? null : l.fill, l.stroke, l.strokeWidth, length, s.color, s.draw, (k) => (k === 'fill' ? ctx.fill() : ctx.stroke()), () => {
        const cut = trimDash(length, propAt(l, 'trimStart', t), propAt(l, 'trimEnd', t), propAt(l, 'trimShift', t), closed(l))
        if (cut === false) return false
        if (cut) { ctx.setLineDash(cut.dash); ctx.lineDashOffset = cut.offset } else if (l.dash > 0) { ctx.setLineDash([l.dash, Math.max(0, l.gap)]); ctx.lineDashOffset = -l.march * t }
        return true
      })
    }
  }
  ctx.restore()
}

/** Draws a layer with its effects, back to front: far copies first, and for each one mark, sides, colored doubles, letters. */
function drawLayer(ctx: C2D, l: Layer, time: number, project: Project, screen: number, images: Images, view: View) {
  if (!l.visible || isSound(l)) return
  const base = l
  l = still(base, time - base.start)
  const n = l.copies ? Math.min(100, Math.max(1, Math.round(l.copies.count))) : 1, delay = Math.max(0, l.copies?.delay ?? 0), inkable = hasInk(l)
  for (let k = n - 1; k >= 0; k--) {
    let at = time - k * delay
    if (at < l.start || at >= l.end) continue
    if (l.choppy > 0) at = l.start + Math.floor((at - l.start) * l.choppy + 1e-6) / l.choppy
    l = still(base, at - base.start)
    const t = at - l.start, fx = propAt(l, 'fx', t), hollow = k > 0 && !!l.copies?.outline
    const pass = (o: Partial<Pass>) => drawPass(ctx, l, at, project, screen, images, view, { ...PLAIN, ...o }, k)
    const over = l.type === 'text' && l.mark && ['strike', 'circle'].includes(l.mark.kind), marks = l.type === 'text' && !!l.mark
    let shadow = true
    if (marks && !over) pass({ part: 'marks', shadow: false })
    if (l.depth && inkable && !hollow && l.depth.size * fx) {
      const size = l.depth.size * fx, a = (l.depth.angle * Math.PI) / 180, scale = Math.abs(poseOf(project, l, at, view)?.s ?? 1) * screen
      const steps = Math.min(Math.max(8, Math.floor(400 / n)), 120, Math.max(1, Math.ceil((Math.abs(size) * scale) / 2)))
      for (let i = steps; i > 0; i--) { pass({ ink: l.depth.color, dx: (Math.cos(a) * size * i) / steps, dy: (Math.sin(a) * size * i) / steps, shadow, over: Math.min(steps, 12) }); shadow = false }
    }
    if (l.split && inkable && !hollow && l.split.size * fx) {
      const f = Math.floor(at * 14), jump = l.split.jitter * (rand(f, 21) < 0.35 ? 1 + rand(f, 22) * 4 : rand(f, 23) - 0.5), size = l.split.size * fx * (1 + jump), a = (l.split.angle * Math.PI) / 180
      for (const [color, side] of [[l.split.a, -1], [l.split.b, 1]] as const) { pass({ ink: color, dx: Math.cos(a) * size * side, dy: Math.sin(a) * size * side, shadow }); shadow = false }
    }
    // The shadow falls from the rearmost drawing only.
    pass({ shadow })
    if (marks && over) pass({ part: 'marks', shadow: false })
  }
}

/** Spare canvases as large as the picture, for layers that have to be put together before they are drawn. */
const spare: OffscreenCanvas[] = []
function borrow<T>(ctx: C2D, fn: (c: OffscreenCanvasRenderingContext2D) => T): T {
  const { width, height } = ctx.canvas, canvas = spare.pop() ?? new OffscreenCanvas(width, height), c = canvas.getContext('2d')!
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height } else c.reset()
  c.setTransform(ctx.getTransform())
  try { return fn(c) } finally { spare.push(canvas) }
}
const stamp = (ctx: C2D, from: OffscreenCanvasRenderingContext2D, how: GlobalCompositeOperation) => {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = how
  ctx.drawImage(from.canvas, 0, 0)
  ctx.restore()
}

/** Rows that serve as a mask. They are not drawn themselves. */
export function maskRows(p: Project): Set<string> {
  const rows = new Set(p.layers.map((l) => l.row))
  return new Set(p.layers.flatMap((l) => (l.visible && l.mask && l.mask.row !== l.row && rows.has(l.mask.row) ? [l.mask.row] : [])))
}

/** Draws one frame. Everything depends only on the arguments, so preview and export match. `px` is device pixels per project pixel. */
export function renderFrame(ctx: C2D, project: Project, time: number, px: number, images: Images, view: View = viewAt(project.camera, time)) {
  project = still(project, time)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.setTransform(px, 0, 0, px, 0, 0)
  const bg = project.background, box = { x: 0, y: 0, w: project.width, h: project.height }
  const draw = (c: C2D, l: Layer) => drawLayer(c, l, time, project, px, images, view)
  if (bg.type !== 'transparent') {
    ctx.fillStyle = bg.type === 'gradient' ? gradient(ctx, bg, box) : bg.color
    ctx.fillRect(0, 0, box.w, box.h)
  }
  if (bg.pattern) drawPattern(ctx, bg.pattern, box.w, box.h, time)
  const windows = maskRows(project)
  for (const l of drawOrder(project, time)) {
    if (windows.has(l.row) || !l.visible) continue
    const inside = l.mask && windows.has(l.mask.row) ? project.layers.filter((m) => m.row === l.mask!.row) : null
    if (!inside && l.blend === 'source-over') { draw(ctx, l); continue }
    // Skips the detour through another canvas while nothing would be drawn.
    const tail = l.copies ? Math.max(0, l.copies.delay) * l.copies.count : 0
    if (time < l.start || time >= l.end + tail) continue
    borrow(ctx, (c) => {
      draw(c, l)
      if (inside) borrow(ctx, (m) => { for (const w of inside) draw(m, { ...w, visible: true }); stamp(c, m, l.mask!.invert ? 'destination-out' : 'destination-in') })
      stamp(ctx, c, l.blend)
    })
  }
  drawLook(ctx, project, time, px)
}
