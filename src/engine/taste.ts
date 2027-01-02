import { restBounds } from './arrange'
import { isSound } from './clip'
import { beatsOf } from './tempo'
import { edges, flies, restOf } from './review'
import { maskRows } from './render'
import { ANIM_PROPS, type Keyframe, type Layer, type Project, type TextLayer } from './types'

const r2 = (v: number) => Math.round(v * 100) / 100
const names = (l: Layer[]) => l.slice(0, 4).map((x) => `"${x.name}"`).join(', ') + (l.length > 4 ? ' ...' : '')
const MOVES = ['x', 'y', 'z', 'scale', 'sx', 'sy'] as const

/** Times in which a layer visibly changes, in seconds of the project. */
function motions(l: Layer): [number, number][] {
  const e = edges(l), out: [number, number][] = []
  if (l.type === 'video' && l.speed || l.code || l.loop || l.more.some((m) => m.phase === 'loop') || (l.type === 'shape' && l.march)) return [[l.start, l.end]]
  if (e.in) out.push([l.start, l.start + e.in])
  if (e.out) out.push([l.end - e.out, l.end])
  for (const keys of Object.values(l.tracks)) keys?.forEach((k, i) => { const n = keys[i + 1]; if (n && n.v !== k.v && k.ease !== 'hold') out.push([l.start + k.t, l.start + n.t]) })
  if (l.type === 'text' && l.counter) out.push([l.start + l.counter.delay, l.start + l.counter.delay + l.counter.duration])
  return out
}

/** What makes a design look unfinished, although nothing in it is wrong. Every rule can be broken on purpose. */
export function taste(p: Project): string[] {
  const out: string[] = [], windows = maskRows(p), seen = p.layers.filter((l) => l.visible && !isSound(l) && !windows.has(l.row) && l.start < p.duration), texts = seen.filter((l): l is TextLayer => l.type === 'text')
  if (!seen.length) return out

  const fonts = [...new Set(texts.map((l) => l.font))]
  if (fonts.length > 3) out.push(`${fonts.length} fonts are used (${fonts.join(', ')}). One or two look more like one design.`)
  const colors = new Set(seen.flatMap((l) => (l.type !== 'image' && l.type !== 'video' && l.fill && !l.fill.color2 ? [l.fill.color.toLowerCase()] : [])))
  if (colors.size > 7) out.push(`${colors.size} different colors are used. Keep to the background, the text, one or two accents.`)
  const kinds = [...new Set(seen.flatMap((l) => (l.in && l.in.preset !== 'custom' ? [l.in.preset] : [])))]
  if (kinds.length > 4) out.push(`${kinds.length} kinds of entrance are used (${kinds.join(', ')}). One or two, with other delays and directions, look calmer.`)

  // Things that arrive at the very same moment.
  const groups = new Map<number, Layer[]>()
  for (const l of seen) if (l.in) { const k = Math.round(l.start / 0.03); groups.set(k, [...(groups.get(k) ?? []), l]) }
  for (const [, g] of groups) { const free = g.filter((l) => !(l.in!.delay ?? 0)); if (free.length > 3) out.push(`${free.length} layers enter together at ${r2(free[0].start)} s: ${names(free)}. Let one lead and the others follow (arrange_layers with "stagger": 0.08).`) }

  const stiff = seen.filter((l) => [l.in, l.out].some((s) => s && s.ease === 'linear' && !['type', 'scramble', 'fade', 'glitch', 'draw'].includes(s.preset)) || MOVES.some((k) => { const t: Keyframe[] = l.tracks[k] ?? []; return t.length > 1 && t.length < 12 && t.some((q, i) => t[i + 1] && q.ease === 'linear' && q.v !== t[i + 1].v && t[i + 1].t - q.t < 1.5) }))
  if (stiff.length) out.push(`${names(stiff)}: moves at constant speed, which looks mechanical. Entrances end softly with "expoOut" or "power(out,4)".`)

  // A hard cut takes everything away at once, and something else comes.
  const starts = [...seen.map((l) => l.start), ...(p.tempo ? beatsOf(p) : p.markers)]
  const gone = seen.filter((l) => !l.out && l.end < p.duration - 0.05 && !seen.some((x) => x !== l && x.row === l.row && x.start < l.end + 0.1 && x.end > l.end + 0.05) && !starts.some((t) => Math.abs(t - l.end) < 0.12) && !(['opacity', 'scale', 'y', 'x', 'trimEnd'] as const).some((k) => { const t = l.tracks[k]; return t?.length && l.end - l.start - t[t.length - 1].t < 0.3 }) && !seen.some((x) => x.name === 'Transition' && x.start < l.end && x.end > l.end))
  if (gone.length) out.push(`${names(gone)}: vanishes abruptly at ${r2(gone[0].end)} s, where nothing else begins. Add "out", or end it with the scene.`)

  const camera = Object.values(p.camera.tracks).some((k) => (k?.length ?? 0) > 1), pattern = p.background.pattern?.speed || p.camera.props.shake
  if (!camera && !pattern) {
    const spans = seen.flatMap(motions).sort((a, b) => a[0] - b[0])
    let at = 0, worst: [number, number] | null = null
    for (const [a, b] of [...spans, [p.duration, p.duration]]) { if (a - at > 2.5 && a - at > (worst ? worst[1] - worst[0] : 0)) worst = [at, a]; at = Math.max(at, b) }
    if (worst) out.push(`Nothing moves from ${r2(worst[0])} to ${r2(worst[1])} s. A slow camera push (set_camera move "push"), a quiet loop, or a moving pattern keeps it alive.`)
  }

  // Nearly the same size or line reads as a mistake. Each of the two is told once, with one example.
  const alike: [TextLayer, TextLayer][] = [], beside: [TextLayer, TextLayer, number][] = []
  const still = (x: Layer) => !x.props.rotation && !ANIM_PROPS.some((k) => ['x', 'y', 'rotation'].includes(k) && x.tracks[k]?.length), px = (l: TextLayer) => Math.round(l.size * l.props.scale)
  if (!flies(p)) for (const [i, l] of texts.entries()) for (const m of texts.slice(i + 1)) {
    const a = restOf(l), b = restOf(m)
    if (Math.min(a.to, b.to) - Math.max(a.from, b.from) < 0.3 || !still(l) || !still(m) || l.path || m.path) continue
    const big = Math.max(px(l), px(m)) / Math.max(1, Math.min(px(l), px(m)))
    if (big > 1.015 && big < 1.12 && l.font === m.font) { alike.push([l, m]); continue }
    if (l.align !== m.align) continue
    const u = restBounds(l), v = restBounds(m), side = Math.abs(l.props.x - m.props.x)
    if ((u.y1 <= v.y0 + 4 || v.y1 <= u.y0 + 4) && side > 2 && side < p.width * 0.012) beside.push([l, m, side])
  }
  if (alike.length) { const [l, m] = alike[0]; out.push(`"${l.name}" (${px(l)} px) and "${m.name}" (${px(m)} px)${alike.length > 1 ? ' and other texts' : ''} have almost the same size. Make them equal, or clearly different (1.5 times or more).`) }
  if (beside.length) { const [l, m, d] = beside[0]; out.push(`"${l.name}" and "${m.name}"${beside.length > 1 ? ' and other texts' : ''} are almost in line, ${Math.round(d)} px apart. Put them exactly in line.`) }
  return out
}
