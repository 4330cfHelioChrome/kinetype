import { poseOf, viewAt } from './camera'
import { isSound } from './clip'
import { propAt } from './keyframes'
import { specLength } from './presets'
import { layerBox, layoutOf, maskRows } from './render'
import type { AnimSpec, Layer, Project, TextLayer } from './types'

/** Finds what a viewer would call a mistake, without drawing anything. Used for the AI connection. */
const r2 = (v: number) => Math.round(v * 100) / 100

/** Seconds that the entrance and the exit of a layer take. */
export function edges(l: Layer): { in: number; out: number } {
  const count = (s: AnimSpec) => (l.type === 'text' ? layoutOf(l).groups[s.unit].length : 1)
  const longest = (phase: 'in' | 'out') => Math.max(0, ...[l[phase], ...l.more.flatMap((m) => (m.phase === phase ? [m.spec as AnimSpec] : []))].map((s) => (s ? (s.delay ?? 0) + specLength(s, count(s)) : 0)))
  return { in: longest('in'), out: longest('out') }
}
/** The part of a layer in which it is at rest, in seconds of the project. Its middle when the motions leave nothing. */
export function restOf(l: Layer): { from: number; to: number } {
  const e = edges(l), length = l.end - l.start, k = Math.min(1, length / (e.in + e.out || 1)), from = l.start + e.in * k, to = l.end - e.out * k
  return to > from ? { from, to } : { from, to: from }
}
export const restTime = (l: Layer) => { const { from, to } = restOf(l); return Math.max(l.start, Math.min((from + to) / 2, l.end - 0.04)) }

/** Bounds on the canvas at a time, in pixels from the top left. The empty space above and below letters is left out. */
export function boundsAt(p: Project, l: Layer, time: number): { x0: number; y0: number; x1: number; y1: number; turned: boolean } | null {
  const q = poseOf(p, l, time, viewAt(p.camera, time))
  if (!q || q.alpha < 0.05) return null
  const b = layerBox(l, time - l.start), cut = l.type === 'text' && !l.path ? Math.min(b.h * 0.2, l.size * 0.22 * Math.abs(propAt(l, 'sy', time - l.start))) : 0, a = (q.r * Math.PI) / 180, xs: number[] = [], ys: number[] = []
  for (const x of [b.x, b.x + b.w]) for (const y of [b.y + cut, b.y + b.h - cut]) { xs.push(q.x + (x * Math.cos(a) - y * Math.sin(a)) * q.s); ys.push(q.y + (x * Math.sin(a) + y * Math.cos(a)) * q.s) }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), turned: Math.abs(Math.sin(a) * Math.cos(a)) > 0.12 }
}
const moving = (l: Layer) => ['x', 'y', 'scale', 'rotation', 'sx', 'sy', 'z'].some((k) => l.tracks[k]?.length)

/** During a flight texts pass the edges on purpose. */
export const flies = (p: Project) => ['x', 'y', 'z', 'zoom', 'rotation'].some((k) => p.camera.tracks[k as 'x']?.length)

/** `ids` limits it to some layers. Without it, the whole project is looked at: also pairs and empty times. */
export function review(p: Project, ids?: string[]): string[] {
  const out: string[] = [], windows = maskRows(p), W = p.width, H = p.height
  const texts = p.layers.filter((l): l is TextLayer => l.type === 'text' && l.visible && l.start < p.duration), mine = ids ? texts.filter((l) => ids.includes(l.id)) : texts
  const flying = flies(p)
  for (const l of mine) {
    const who = `"${l.name}"`, e = edges(l), length = l.end - l.start, rest = restOf(l), t = Math.min(restTime(l), p.duration), b = boundsAt(p, l, t)
    if (/\*[^*\n]+\*/.test(l.text) && !l.accent) out.push(`${who} shows its asterisks, because "accent" is not set. Set a color, or remove them.`)
    if (e.in + e.out > length * 1.05) out.push(`${who} lasts ${r2(length)} s, but its entrance and exit need ${r2(e.in + e.out)} s. They run faster and the text never rests. Make the layer longer, or the motions shorter.`)
    if (b && !(flying && !l.pinned)) {
      const over = ([['left', -b.x0], ['right', b.x1 - W], ['top', -b.y0], ['bottom', b.y1 - H]] as const).filter(([, v]) => v > 1), width = b.x1 - b.x0
      const drifts = moving(l) && over.length > 0 && l.tracks.x?.length
      if (over.length && !drifts) out.push(`${who} reaches beyond the canvas: ${over.map(([side, v]) => `${Math.round(v)} px ${side}`).join(', ')}.${width > W * 0.92 ? ' "fitWidth" makes a text fit.' : ''}`)
      else if (!over.length && Math.min(b.x0, W - b.x1) < W * 0.025) out.push(`${who} nearly touches the edge (${Math.round(Math.max(0, Math.min(b.x0, W - b.x1)))} px left). Leave about ${Math.round(W * 0.05)} px, for example with "fitWidth": 0.9.`)
    }
    if (ids || !b) continue
    const q = poseOf(p, l, t, viewAt(p.camera, t)), size = l.size * Math.abs(q?.s ?? 1), words = l.text.split(/\s+/).filter(Boolean).length + (l.text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/g)?.length ?? 0) / 6
    if (size < Math.min(W, H) * 0.022 && !windows.has(l.row)) out.push(`${who} is small: ${Math.round(size)} px on a canvas of ${W} x ${H}. Most people see videos on a phone.`)
    const read = rest.to - rest.from + Math.min(e.in + e.out, length) * 0.4, need = 0.15 + words * 0.2
    if (read < need && l.text.length > 1 && !flying) out.push(`${who} can be read for about ${r2(read)} s; ${Math.round(words)} ${words < 1.5 ? 'word needs' : 'words need'} about ${r2(need)} s.`)
  }
  if (ids) return out
  const still = texts.filter((l) => !windows.has(l.row) && !l.mask)
  for (const [i, l] of still.entries()) for (const m of still.slice(i + 1)) {
    const A = restOf(l), B = restOf(m), from = Math.max(A.from, B.from), to = Math.min(A.to, B.to, p.duration)
    if (to - from < 0.1) continue
    const t = (from + to) / 2, a = boundsAt(p, l, t), b = boundsAt(p, m, t)
    if (!a || !b || a.turned || b.turned || propAt(l, 'opacity', t - l.start) < 0.3 || propAt(m, 'opacity', t - m.start) < 0.3 || l.path || m.path) continue
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), least = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0))
    if (w > 0 && h > 0 && w * h > least * 0.08) out.push(`"${l.name}" and "${m.name}" lie on top of each other at ${r2(t)} s.`)
  }
  const busy = p.layers.filter((l) => l.visible && !isSound(l) && !windows.has(l.row)).map((l) => [l.start, l.end]).sort((a, b) => a[0] - b[0])
  let at = 0
  const empty = (to: number) => { if (to - at > 0.15) out.push(`Nothing is on the canvas from ${r2(at)} to ${r2(to)} s.${to >= p.duration - 0.01 && at > 0 ? ` Set the duration to ${r2(at)}, or fill it.` : ''}`) }
  for (const [a, b] of busy) { if (a > at) empty(Math.min(a, p.duration)); at = Math.max(at, b) }
  if (at < p.duration) empty(p.duration)
  return out
}
