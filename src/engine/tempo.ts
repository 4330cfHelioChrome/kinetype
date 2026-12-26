import type { Project, Tempo, TempoPart } from './types'

/** One step of the beat. `level` 0 starts a bar, 1 a beat, 2 lies between beats. `hit` steps attract layers. */
export interface Step { t: number; level: 0 | 1 | 2; bar: number; hit: boolean }
const EPS = 1e-4
export const PART: TempoPart = { at: 0, bpm: 120, beats: 4, unit: 4, div: 1, swing: 0, hits: null }
export const makeTempo = (o: Partial<TempoPart> = {}): Tempo => ({ snap: true, parts: [{ ...PART, ...o }] })

/** Seconds of one beat. BPM counts quarter notes, as music programs do, so an eighth in 7/8 lasts half as long. */
export const beatLength = (p: TempoPart) => ((60 / p.bpm) * 4) / p.unit
export const barLength = (p: TempoPart) => beatLength(p) * p.beats
/** Steps in a bar. A division of 0 leaves only the start of the bar. */
export const stepsOf = (p: TempoPart) => (p.div ? p.beats * p.div : 1)
export const stepLength = (p: TempoPart) => barLength(p) / stepsOf(p)
export const isHit = (p: TempoPart, i: number) => p.hits?.length !== stepsOf(p) || p.hits[i] === '1'
/** Time of a step inside its bar. Swing delays every second step, at most to three quarters of the pair. */
const inBar = (p: TempoPart, i: number) => stepLength(p) * (i + (p.div % 2 === 0 && p.div && i % 2 ? p.swing * 0.5 : 0))

/** Number of the bar that each part starts with. A bar cut short by a change counts as a bar. */
export function firstBars(parts: TempoPart[]): number[] {
  const out = [1]
  for (let i = 1; i < parts.length; i++) out.push(out[i - 1] + Math.max(1, Math.ceil((parts[i].at - parts[i - 1].at) / barLength(parts[i - 1]) - EPS)))
  return out
}

let memo: { tempo: Tempo; end: number; steps: Step[]; hits: number[] } | null = null
function build(tempo: Tempo, end: number) {
  if (memo?.tempo === tempo && memo.end === end) return memo
  const steps: Step[] = [], bars = firstBars(tempo.parts)
  tempo.parts.forEach((p, k) => {
    const stop = Math.min(end + EPS, (tempo.parts[k + 1]?.at ?? Infinity) - EPS), n = stepsOf(p), len = barLength(p)
    for (let b = 0; p.at + b * len < stop; b++) for (let i = 0; i < n; i++) {
      const t = p.at + b * len + inBar(p, i)
      if (t < stop) steps.push({ t, level: i === 0 ? 0 : p.div && i % p.div === 0 ? 1 : 2, bar: bars[k] + b, hit: isHit(p, i) })
    }
  })
  return (memo = { tempo, end, steps, hits: steps.filter((s) => s.hit).map((s) => s.t) })
}
export const stepsIn = (tempo: Tempo, end: number) => build(tempo, end).steps
export const hitsIn = (tempo: Tempo, end: number) => build(tempo, end).hits

/** Moments that motions, camera moves and layers can follow: the beat and the markers set by hand. */
export function beatsOf(p: Project): number[] {
  if (!p.tempo) return p.markers
  const hits = hitsIn(p.tempo, p.duration)
  return p.markers.length ? [...hits, ...p.markers.filter((m) => !hits.some((h) => Math.abs(h - m) < 0.02))].sort((a, b) => a - b) : hits
}

/** Index of the first value that is larger than t. */
function after(list: number[], t: number) {
  let lo = 0, hi = list.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] > t) hi = m; else lo = m + 1 }
  return lo
}
export function nearest(list: number[], t: number): number | null {
  const i = after(list, t), a = list[i - 1], b = list[i]
  return a === undefined ? b ?? null : b === undefined ? a : t - a <= b - t ? a : b
}
/** The last beat at or before t. */
export const before = (list: number[], t: number): number | null => list[after(list, t + EPS) - 1] ?? null
/** The next beat after t. */
export const next = (list: number[], t: number): number | null => list[after(list, t + EPS)] ?? null
export const partAt = (tempo: Tempo, t: number) => Math.max(0, tempo.parts.findLastIndex((p) => p.at <= t + EPS))

/** Changes one part. The parts after it keep their bar, so they move when the tempo or the time signature changes. */
export function editPart(tempo: Tempo, i: number, o: Partial<TempoPart>): Tempo {
  const old = tempo.parts, now = { ...old[i], ...o }
  if (stepsOf(now) !== stepsOf(old[i]) && !('hits' in o)) now.hits = null
  if (i) now.at = Math.max(old[i - 1].at + 0.05, now.at)
  const parts = [...old.slice(0, i), now], ratio = barLength(now) / barLength(old[i])
  for (let j = i + 1; j < old.length; j++) {
    const gap = old[j].at - old[j - 1].at
    // Moving a later part only in time leaves the ones behind it where they are.
    parts.push({ ...old[j], at: j === i + 1 ? (i && ratio === 1 ? Math.max(now.at + 0.05, old[j].at) : now.at + gap * ratio) : parts[j - 1].at + gap })
  }
  return { ...tempo, parts }
}
/** Starts a new part on the beat nearest to t, with the settings that applied there. Returns the same tempo when one starts there already. */
export function addPart(tempo: Tempo, t: number): { tempo: Tempo; index: number } {
  const k = partAt(tempo, t), p = tempo.parts[k], beat = beatLength(p), at = p.at + Math.max(0, Math.round((t - p.at) / beat)) * beat
  const same = tempo.parts.findIndex((q) => Math.abs(q.at - at) < 0.05)
  if (same >= 0) return { tempo, index: same }
  return { tempo: { ...tempo, parts: [...tempo.parts, { ...p, at }].sort((a, b) => a.at - b.at) }, index: tempo.parts.filter((q) => q.at < at).length }
}
export const removePart = (tempo: Tempo, i: number): Tempo => ({ ...tempo, parts: tempo.parts.filter((_, j) => j !== i || !i) })
/** Time at which part i would start on the given bar. */
export const timeOfBar = (tempo: Tempo, i: number, bar: number) => { const q = tempo.parts[i - 1]; return q.at + Math.max(1, bar - firstBars(tempo.parts)[i - 1]) * barLength(q) }

/** Spreads n hits as evenly as possible over the steps, the first on step one: 3 of 8 is the tresillo. */
export const spread = (n: number, steps: number) => Array.from({ length: steps }, (_, i) => ((i * n) % steps < n ? '1' : '0')).join('')
export const RHYTHMS: { id: string; name: string; hits: (p: TempoPart) => string | null }[] = (() => {
  const by = (f: (beat: number, sub: number, p: TempoPart) => boolean) => (p: TempoPart) => Array.from({ length: stepsOf(p) }, (_, i) => (f(Math.floor(i / Math.max(1, p.div)), p.div ? i % p.div : 0, p) ? '1' : '0')).join('')
  return [
    { id: 'all', name: 'Every step', hits: () => null },
    { id: 'beats', name: 'Only the beats', hits: by((_b, s) => s === 0) },
    { id: 'one', name: 'Only the first beat', hits: by((b, s) => b === 0 && s === 0) },
    { id: 'back', name: 'Backbeat (2 and 4)', hits: by((b, s) => b % 2 === 1 && s === 0) },
    { id: 'off', name: 'Offbeat (between the beats)', hits: by((_b, s, p) => p.div > 1 && s === Math.floor(p.div / 2)) },
    { id: 'gallop', name: 'Gallop (long, short, short)', hits: by((_b, s, p) => (p.div === 4 ? s !== 1 : s !== 1 || p.div < 3)) },
    { id: 'tresillo', name: 'Tresillo (3 + 3 + 2)', hits: (p) => spread(Math.max(1, Math.round((stepsOf(p) * 3) / 8)), stepsOf(p)) },
  ]
})()

/** Finds the steady tempo behind a list of onsets, and the time of its first beat. */
export function estimateTempo(times: number[], lo = 70, hi = 180): { bpm: number; at: number } | null {
  if (times.length < 6) return null
  const score = (bpm: number) => {
    let x = 0, y = 0
    for (const t of times) { const a = (t * bpm * Math.PI) / 30; x += Math.cos(a); y += Math.sin(a) }
    return { r: Math.hypot(x, y) / times.length, a: Math.atan2(y, x) }
  }
  let bpm = lo, top = 0
  const look = (a: number, b: number, by: number, gain: number) => { for (let v = a; v <= b; v += by) { const { r } = score(v); if (r > top * gain) { top = r; bpm = v } } }
  // A faster multiple fits equally well, so it has to be clearly better.
  look(lo, hi, 0.05, 1.02)
  look(Math.max(lo, bpm - 0.1), bpm + 0.1, 0.005, 1)
  if (top < 0.35) return null
  const whole = Math.round(bpm)
  if (score(whole).r > top * 0.97) bpm = whole
  const len = 60 / bpm, at = (score(bpm).a / (Math.PI * 2)) * len
  return { bpm: Math.round(bpm * 100) / 100, at: Math.round((at < -0.02 ? at + len : Math.max(0, at)) * 1000) / 1000 }
}
/** Tempo of regular taps, or null while there are too few. */
export function tapTempo(taps: number[]): number | null {
  if (taps.length < 3) return null
  return Math.min(400, Math.max(20, Math.round((600 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0])) / 10))
}
