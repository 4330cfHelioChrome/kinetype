import { drawOrder, poseOf, viewAt, type View } from './camera'
import { curveOf, type Curve, type Spot } from './curve'
import { easing } from './easing'
import { propAt } from './keyframes'
import { animState, loopPreset, progress, rand, specLength, state, type Ctx, type UnitState } from './presets'
import { codeState } from './script'
import type { Layer, Paint, Project, ShapeLayer, TextLayer, Unit } from './types'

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
  const key = [l.text, l.font, l.size, l.weight, l.italic, l.align, l.lineHeight, tracking, l.accent !== null].join('|')
  const hit = layouts.get(key)
  if (hit) return hit
  if (layouts.size > 400) layouts.clear()
  ctx.save()
  ctx.font = fontOf(l)
  ctx.letterSpacing = `${tracking}px`
  const width = (s: string) => (s ? ctx.measureText(s).width : 0)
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

export const layoutOf = (l: TextLayer) => layoutText(measureCtx(), l, l.props.tracking)
function measureCtx(): C2D {
  scratch ??= new OffscreenCanvas(1, 1).getContext('2d')!
  return scratch
}
let scratch: C2D | null = null

/** The curve of a text layer at time t of the layer, moved by "along". Null for straight text. */
export function curveAt(l: TextLayer, t: number): Curve | null {
  if (!l.path) return null
  const c = curveOf(l.path, propAt(l, 'bend', t), layoutText(measureCtx(), l, propAt(l, 'tracking', t)).groups.layer[0].w, l.align), along = propAt(l, 'along', t)
  return along ? { ...c, at: (s) => c.at(s + along) } : c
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

/** Bounds of the content before any transform. */
function contentBox(l: Layer, t: number): Box {
  if (l.type === 'text') {
    const layout = layoutText(measureCtx(), l, propAt(l, 'tracking', t)), curve = curveAt(l, t)
    return curve ? curvedBox(layout, curve) : layout.groups.layer[0]
  }
  return { x: -l.w / 2, y: -l.h / 2, w: l.w, h: l.h }
}
/** Bounds of the layer's content around its own origin, stretched, but before it is scaled, turned and moved. */
export function layerBox(l: Layer, t = 0): Box {
  const b = contentBox(l, t), sx = propAt(l, 'sx', t), sy = propAt(l, 'sy', t)
  return sx === 1 && sy === 1 ? b : { x: sx < 0 ? (b.x + b.w) * sx : b.x * sx, y: sy < 0 ? (b.y + b.h) * sy : b.y * sy, w: b.w * Math.abs(sx), h: b.h * Math.abs(sy) }
}

function gradient(ctx: C2D, angle: number, b: Box, c1: string, c2: string) {
  const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a)
  const r = (Math.abs(dx) * b.w + Math.abs(dy) * b.h) / 2, x = b.x + b.w / 2, y = b.y + b.h / 2
  const g = ctx.createLinearGradient(x - dx * r, y - dy * r, x + dx * r, y + dy * r)
  g.addColorStop(0, c1)
  g.addColorStop(1, c2)
  return g
}
const paint = (ctx: C2D, p: Paint, b: Box) => (p.color2 ? gradient(ctx, p.angle, b, p.color, p.color2) : p.color)

interface Mod { unit: Unit; states: UnitState[] }

function modsOf(l: Layer, t: number, groups: Record<Unit, Box[]>, markers: number[]): Mod[] {
  const length = l.end - l.start
  const count = (u: Unit) => groups[u].length
  const total = specLength(l.in, l.in ? count(l.in.unit) : 0) + specLength(l.out, l.out ? count(l.out.unit) : 0)
  const squeeze = total > length ? length / total : 1
  const whole = groups.layer[0]
  const each = (unit: Unit, fn: (c: Ctx) => Partial<UnitState>): Mod => ({
    unit,
    states: groups[unit].map((g, i) => state(fn({
      i, n: groups[unit].length, w: g.w, h: g.h, t, cx: g.x + g.w / 2 - whole.x - whole.w / 2, cy: g.y + g.h / 2 - whole.y - whole.h / 2,
    }))),
  })
  const mods: Mod[] = []
  for (const phase of ['in', 'out'] as const) {
    const spec = l[phase]
    if (!spec) continue
    const ease = easing(spec.ease)
    const mod = each(spec.unit, (c) => {
      const raw = progress(spec, phase, c.i, c.n, t, length, squeeze)
      return raw >= 1 ? {} : animState(spec, ease(raw), raw, c)
    })
    mods.push(mod)
  }
  const loop = l.loop, lpDef = loop && loopPreset(loop.preset)
  if (loop && lpDef) mods.push(each(loop.unit, (c) => lpDef.fn(t * loop.speed - c.i * loop.stagger, loop.amount, c, (t / length) * loop.speed, loop.color)))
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

function shapePath(ctx: C2D, l: ShapeLayer) {
  const { w, h } = l
  ctx.beginPath()
  if (l.shape === 'rect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(l.radius, w / 2, h / 2))
  else if (l.shape === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (l.shape === 'line') { ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0) }
  else {
    const n = l.shape === 'triangle' ? 3 : Math.max(3, Math.round(l.points))
    const star = l.shape === 'star', steps = star ? n * 2 : n
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2 - Math.PI / 2, r = star && i % 2 ? 0.45 : 1
      ctx.lineTo((Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2)
    }
    ctx.closePath()
  }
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

function drawLayer(ctx: C2D, l: Layer, time: number, project: Project, screen: number, images: Images, view: View) {
  if (!l.visible || time < l.start || time >= l.end) return
  const t = time - l.start
  const pose = poseOf(project, l, time, view), opacity = propAt(l, 'opacity', t) * (pose?.alpha ?? 0)
  if (!pose || opacity <= 0 || pose.s === 0) return
  // Blur and shadow do not follow the canvas transform, so the camera's enlargement is applied by hand.
  const px = screen * pose.cam, skew = propAt(l, 'skew', t), sx = propAt(l, 'sx', t), sy = propAt(l, 'sy', t)
  if (!sx || !sy) return
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.rotate((pose.r * Math.PI) / 180)
  if (skew) ctx.transform(1, 0, slant(skew), 1, 0, 0)
  ctx.scale(pose.s * sx, pose.s * sy)
  ctx.globalAlpha = Math.min(1, opacity)
  ctx.globalCompositeOperation = l.blend
  ctx.lineJoin = 'round'
  if (l.shadow) {
    ctx.shadowColor = l.shadow.color
    ctx.shadowBlur = l.shadow.blur * px
    ctx.shadowOffsetX = l.shadow.x * px
    ctx.shadowOffsetY = l.shadow.y * px
  }
  const blur = Math.max(0, propAt(l, 'blur', t)) + pose.blur / pose.cam

  /** Fill and stroke with support for the self-drawing outline. */
  const ink = (box: Box, base: Paint | null, stroke: string, strokeWidth: number, length: number, color: string | null, draw: number, op: (kind: 'fill' | 'stroke') => void) => {
    const fill = color ?? (base ? paint(ctx, base, box) : null)
    if (draw < 1) {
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
    if (strokeWidth > 0) { ctx.strokeStyle = stroke; ctx.lineWidth = strokeWidth; op('stroke') }
    if (fill) { ctx.fillStyle = fill; op('fill') }
  }

  if (l.type === 'text') {
    const tracking = propAt(l, 'tracking', t)
    const { runs, groups, accents } = layoutText(ctx, l, tracking)
    const mods = modsOf(l, t, groups, project.markers)
    const curve = curveAt(l, t), bent = curve && { curve, box: curvedBox({ runs, groups, accents }, curve) }
    const finest = accents || curve ? 'char' : RANK.find((u) => mods.some((m) => m.unit === u)) ?? 'line'
    ctx.font = fontOf(l)
    ctx.letterSpacing = `${tracking}px`
    for (const r of runs[finest]) {
      ctx.save()
      const s = applyMods(ctx, mods, r.idx, groups, px, blur, bent)
      if (s) {
        if (curve) enter(ctx, curve.at(r.x + r.w / 2), r.x + r.w / 2)
        const text = s.glyph ? graphemes(r.text).map((c, i) => (c.trim() ? substitute(c, s.glyph + i) : c)).join('') : r.text
        const x = s.glyph ? r.x + (r.w - ctx.measureText(text).width) / 2 : r.x
        // The stroke sits outside the letters: it is drawn at double width and the fill covers the inner half.
        ink(groups.layer[0], l.fill, l.stroke, l.strokeWidth * 2, l.size * 5, s.color ?? (r.accent ? l.accent : null), s.draw, (k) => (k === 'fill' ? ctx.fillText(text, x, r.y) : ctx.strokeText(text, x, r.y)))
      }
      ctx.restore()
    }
  } else {
    const box = contentBox(l, t)
    const groups = { char: [box], word: [box], line: [box], layer: [box] }
    const s = applyMods(ctx, modsOf(l, t, groups, project.markers), { char: 0, word: 0, line: 0, layer: 0 }, groups, px, blur)
    if (s && l.type === 'image') {
      const img = images.get(l.asset)
      if (img) ctx.drawImage(img, box.x, box.y, box.w, box.h)
    } else if (s && l.type === 'shape') {
      shapePath(ctx, l)
      ink(box, l.shape === 'line' ? null : l.fill, l.stroke, l.strokeWidth, (l.w + l.h) * 2.2, s.color, s.draw, (k) => (k === 'fill' ? ctx.fill() : ctx.stroke()))
    }
  }
  ctx.restore()
}

/** Draws one frame. Everything depends only on the arguments, so preview and export match. `px` is device pixels per project pixel. */
export function renderFrame(ctx: C2D, project: Project, time: number, px: number, images: Images, view: View = viewAt(project.camera, time)) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.setTransform(px, 0, 0, px, 0, 0)
  const bg = project.background, box = { x: 0, y: 0, w: project.width, h: project.height }
  if (bg.type !== 'transparent') {
    ctx.fillStyle = bg.type === 'gradient' ? gradient(ctx, bg.angle, box, bg.color, bg.color2) : bg.color
    ctx.fillRect(0, 0, box.w, box.h)
  }
  for (const l of drawOrder(project, time)) drawLayer(ctx, l, time, project, px, images, view)
}
