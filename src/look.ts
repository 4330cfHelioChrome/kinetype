import { boundsAt, flies, restTime } from './engine/review'
import { renderFrame } from './engine/render'
import type { Keyframe, Project } from './engine/types'
import { clipReader } from './export/clips'
import { images } from './media'

// What the AI connection sees of a project apart from its frames: how well texts stand out, and graphs.

const light = (r: number, g: number, b: number) => { const f = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }

/** Texts that hardly differ from what is around them. Each one is drawn with and without its layer. */
export async function faint(p: Project): Promise<string[]> {
  const out: string[] = [], px = Math.min(1, 480 / Math.max(p.width, p.height)), W = Math.max(1, Math.round(p.width * px)), H = Math.max(1, Math.round(p.height * px)), clips = clipReader(p, images)
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!, shot = (q: Project, t: number) => { renderFrame(ctx, q, t, px, clips.images); return ctx.getImageData(0, 0, W, H).data }
  const masks = new Set(p.layers.flatMap((l) => (l.mask ? [l.mask.row] : [])))
  const texts = p.layers.filter((l) => l.type === 'text' && l.visible && !masks.has(l.row)).map((l) => ({ l, t: Math.min(restTime(l), p.duration - 0.001) })).sort((a, b) => a.t - b.t).slice(0, 80)
  try {
    for (const { l, t } of texts) {
      const box = boundsAt(p, l, t)
      if (p.background.type === 'transparent' || !box || box.x1 < 0 || box.y1 < 0 || box.x0 > p.width || box.y0 > p.height) continue
      // The camera is somewhere else at this moment.
      if (flies(p) && !l.pinned && (box.x0 < 0 || box.y0 < 0 || box.x1 > p.width || box.y1 > p.height)) continue
      await clips.at(t)
      const a = shot(p, t), b = shot({ ...p, layers: p.layers.map((x) => (x.id === l.id ? { ...x, visible: false } : x)) }, t), strong: number[] = [], spots: [number, number][] = []
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        if (d < 12) continue
        const x = light(a[i], a[i + 1], a[i + 2]), y = light(b[i], b[i + 1], b[i + 2])
        strong.push((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05))
        spots.push([(i / 4) % W, strong[strong.length - 1]])
      }
      if (strong.length < 6) { out.push(`"${l.name}" cannot be seen at ${Math.round(t * 100) / 100} s. It has the color of what is behind it, or something covers it.`); continue }
      // The edges of letters are blended, so the better half counts. A quarter of it may still lie on something bright.
      strong.sort((x, y) => x - y)
      const typical = strong[Math.floor(strong.length * 0.6)]
      const weak = () => {
        // About two parts per letter, so that a single letter over something bright is found too.
        const lo = Math.min(...[box.x0 * px, W].map(Math.floor)), hi = Math.ceil(box.x1 * px), n = Math.min(24, 2 * [...(l as { text: string }).text].length), parts: number[][] = Array.from({ length: n }, () => [])
        for (const [x, c] of spots) if (x >= lo && x <= hi) parts[Math.min(n - 1, Math.floor(((x - lo) / Math.max(1, hi - lo)) * n))].push(c)
        // The blended edges of small letters are weak everywhere, so a part counts when it is much weaker than the whole text.
        const low = (q: number[]) => q.filter((c) => c < 1.35).length / q.length, all = low(strong)
        return parts.some((q) => q.length > 24 && low(q) > all + 0.25)
      }
      if (typical >= 2.2 && weak()) out.push(`Part of "${l.name}" is hard to see at ${Math.round(t * 100) / 100} s, because what is behind it changes there. Look at that frame.`)
      if (typical < 2.2) out.push(`"${l.name}" is hard to see at ${Math.round(t * 100) / 100} s: contrast ${typical.toFixed(1)}, better 3 or more. Change its color, or add a box, a shadow or a dark shape behind it.`)
    }
  } finally { clips.close() }
  return out
}

export interface Graph { name: string; from: number; to: number; at: (t: number) => number; keys: Keyframe[] }
export function drawGraphs(list: Graph[]): HTMLCanvasElement {
  const cols = list.length > 1 ? 2 : 1, rows = Math.ceil(list.length / cols), w = 620, h = 270, L = 64, R = 18, T = 34, B = 30, c = document.createElement('canvas')
  c.width = cols * w; c.height = rows * h
  const x = c.getContext('2d')!, show = (v: number) => String(Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100)
  x.fillStyle = '#101216'; x.fillRect(0, 0, c.width, c.height)
  list.forEach((g, i) => {
    const X = (i % cols) * w, Y = Math.floor(i / cols) * h, n = 400, vs = Array.from({ length: n + 1 }, (_, k) => g.at(g.from + ((g.to - g.from) * k) / n))
    let lo = Math.min(...vs), hi = Math.max(...vs)
    if (hi - lo < 1e-6) { lo -= 1; hi += 1 }
    const px = (t: number) => X + L + ((t - g.from) / (g.to - g.from)) * (w - L - R), py = (v: number) => Y + T + (1 - (v - lo) / (hi - lo)) * (h - T - B)
    x.font = '14px "IBM Plex Sans", sans-serif'; x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(g.name.slice(0, 80), X + L, Y + 21)
    x.font = '12px "IBM Plex Mono", monospace'; x.lineWidth = 1
    for (const v of [lo, (lo + hi) / 2, hi]) { x.strokeStyle = '#2b313b'; x.beginPath(); x.moveTo(X + L, py(v)); x.lineTo(X + w - R, py(v)); x.stroke(); x.fillStyle = '#9aa4b2'; x.textAlign = 'right'; x.fillText(show(v), X + L - 6, py(v) + 4) }
    x.textAlign = 'center'
    for (let k = 0; k <= 4; k++) { const t = g.from + ((g.to - g.from) * k) / 4; x.fillText(`${show(t)}`, px(t), Y + h - 10) }
    x.strokeStyle = '#7fd1b9'; x.lineWidth = 2; x.beginPath()
    vs.forEach((v, k) => x[k ? 'lineTo' : 'moveTo'](px(g.from + ((g.to - g.from) * k) / n), py(v)))
    x.stroke()
    if (g.keys.length < 40) for (const k of g.keys) if (k.t >= g.from && k.t <= g.to) { x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(px(k.t), py(Math.min(hi, Math.max(lo, k.v))), 4, 0, 7); x.fill() }
  })
  return c
}
