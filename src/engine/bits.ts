import { graphemes, parseAccents } from './render'
import { shown } from './text'
import type { Bit, TextLayer } from './types'

/** Letters that are changed by hand. They are counted without spaces, as they are drawn. */
export const makeBit = (o: Partial<Bit> = {}): Bit => ({ x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, color: null, font: null, ...o })
export const lettersOf = (l: TextLayer) => shown(l, l.end - l.start).text.split('\n').flatMap((s) => parseAccents(s, l.accent !== null).text.split(/\s+/).flatMap(graphemes))

export const withBits = (l: TextLayer, ids: number[], fn: (b: Bit, i: number) => Bit = (b) => b): TextLayer =>
  ({ ...l, bits: { ...l.bits, ...Object.fromEntries(ids.map((i) => [i, fn(l.bits[i] ?? makeBit(), i)])) } })

/** Renumbers changed letters and their keyframes. Those without a new number are dropped. */
export function renumber(l: TextLayer, to: (i: number) => number | null): TextLayer {
  const bits: TextLayer['bits'] = {}, tracks: TextLayer['tracks'] = {}
  for (const [k, b] of Object.entries(l.bits)) { const n = to(Number(k)); if (n !== null) bits[n] = b }
  for (const [k, keys] of Object.entries(l.tracks)) {
    const m = /^bits\.(\d+)\.(.+)$/.exec(k), n = m ? to(Number(m[1])) : null
    if (!m) tracks[k] = keys
    else if (n !== null) tracks[`bits.${n}.${m[2]}`] = keys
  }
  return { ...l, bits, tracks }
}
/** The changed letters of `before` stay with their letters after the text was edited. */
export function keepBits(before: TextLayer, after: TextLayer): TextLayer {
  if (!Object.keys(before.bits).length) return after
  const a = lettersOf(before), b = lettersOf(after)
  let head = 0, tail = 0
  while (head < Math.min(a.length, b.length) && a[head] === b[head]) head++
  while (tail < Math.min(a.length, b.length) - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  // A letter that was only exchanged keeps its place, so typing over a word does not lose the work on it.
  return renumber(after, (i) => (i < head ? i : i >= a.length - tail ? i + b.length - a.length : a.length === b.length ? i : null))
}
export const resetBits = (l: TextLayer, ids: number[]): TextLayer => renumber(l, (i) => (ids.includes(i) ? null : i))
