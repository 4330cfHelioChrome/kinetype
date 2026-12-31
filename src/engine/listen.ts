/** Something sung without a long pause. Times are seconds of the music file. `tokens` are syllables or parts of words and when they begin. */
export interface Phrase { start: number; end: number; language: string; text: string; better: string | null; tokens: [string, number][] }
export interface Placed { start: number; end: number; /** 0..1, how much of the text was heard there. */ sure: number; words: { text: string; start: number; end: number }[] }

/** The sounds of a text that can be compared: letters without marks. Korean syllables fall into their parts, so one wrong vowel is a small mistake. */
export const sounds = (s: string) => [...s.normalize('NFKD').toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c))

interface Heard { c: string; t: number; e: number; phrase: number }
function heardIn(phrases: Phrase[]): Heard[] {
  return phrases.flatMap((p, phrase) => {
    const spread = (text: string, t: number, e: number) => { const cs = sounds(text); return cs.map((c, i) => ({ c, t: t + ((e - t) * i) / cs.length, e: t + ((e - t) * (i + 1)) / cs.length, phrase })) }
    const fine = p.tokens.flatMap(([text, t], i) => spread(text, t, Math.max(t + 0.04, Math.min(p.tokens[i + 1]?.[1] ?? p.end, t + 0.7))))
    // A language that only the better model knows: its words are spread over the phrase.
    if (p.better && fine.length && agreement(fine.map((h) => h.c), sounds(p.better)) < 0.35) return spread(p.better, p.start, p.end)
    return fine
  })
}
const agreement = (a: string[], b: string[]) => pairs(a, b).length / Math.max(1, a.length, b.length)

/** Which letters of `a` belong to which of `b`, both in order. */
function pairs(a: string[], b: string[]): [number, number][] {
  const n = a.length, m = b.length, w = m + 1
  if (n * m > 6e7) throw new Error('The text is too long to be placed at once. Give it in two parts, with the times of the first lines.')
  const way = new Uint8Array((n + 1) * w)
  // What was heard before and after the text costs nothing.
  let row = new Float32Array(w), next = new Float32Array(w)
  for (let i = 1; i <= n; i++) {
    next[0] = -0.7 * i
    for (let j = 1; j <= m; j++) {
      const both = row[j - 1] + (a[i - 1] === b[j - 1] ? 2 : -1), up = row[j] - 0.7, left = next[j - 1] - (i === n ? 0 : 0.7)
      if (both >= up && both >= left) { next[j] = both; way[i * w + j] = 1 } else if (up >= left) { next[j] = up; way[i * w + j] = 2 } else { next[j] = left; way[i * w + j] = 3 }
    }
    [row, next] = [next, row]
  }
  const out: [number, number][] = []
  for (let i = n, j = m; i > 0 && j > 0;) {
    const d = way[i * w + j]
    if (d === 1) { i--; j--; if (a[i] === b[j]) out.push([i, j]) } else if (d === 2) i--
    else j--
  }
  return out.reverse()
}

/** Finds when each line is sung. The text may differ from what was heard. Lines that were not heard are put between their neighbours. */
export function placeLines(lines: string[], phrases: Phrase[]): Placed[] {
  const heard = heardIn(phrases), text = lines.map((l) => l.split(/\s+/).filter(Boolean).map((w) => ({ w, s: sounds(w) }))), all = text.flatMap((ws) => ws.flatMap((w) => w.s)), match = new Map(pairs(all, heard.map((h) => h.c)))
  const end = phrases.at(-1)?.end ?? 0
  let at = 0
  const rough = text.map((ws) => {
    const from = at, n = ws.reduce((s, w) => s + w.s.length, 0)
    at += n
    const hits: { k: number; h: number }[] = []
    for (let k = 0; k < n; k++) { const h = match.get(from + k); if (h !== undefined) hits.push({ k, h }) }
    // Letters that belong to another place by chance lie far away.
    const groups: typeof hits[] = []
    for (const x of hits) { const g = groups.at(-1); if (g && heard[x.h].t - heard[g.at(-1)!.h].t < 4) g.push(x); else groups.push([x]) }
    const best = groups.sort((a, b) => b.length - a.length)[0] ?? [], sure = n ? best.length / n : 0
    if (sure < 0.25 || best.length < 2) return null
    const a = best[0], z = best.at(-1)!, pace = Math.min(0.3, Math.max(0.03, (heard[z.h].t - heard[a.h].t) / Math.max(1, z.k - a.k))), first = heard[a.h], last = heard[z.h]
    // The begin of a phrase is measured on the sound itself, and so is more exact.
    const opens = heard[a.h - 1]?.phrase !== first.phrase && Math.abs(first.t - phrases[first.phrase].start) < 0.5, closes = heard[z.h + 1]?.phrase !== last.phrase && phrases[last.phrase].end - last.t < 3
    const start = Math.max(0, opens ? phrases[first.phrase].start : first.t - a.k * pace), stop = Math.max(start + 0.1, closes ? phrases[last.phrase].end : last.e + (n - 1 - z.k) * pace)
    const time = (k: number) => { let p = { k: 0, t: start }, q = { k: n, t: stop }; for (const x of best) { const t = Math.max(start, heard[x.h].t); if (x.k <= k) p = { k: x.k, t }; else { q = { k: x.k, t }; break } } return p.t + ((q.t - p.t) * (k - p.k)) / Math.max(1, q.k - p.k) }
    let k = 0
    const begins = ws.map((w) => { const t = k === 0 ? start : time(k); k += w.s.length; return t })
    return { start, end: stop, sure, words: ws.map((w, i) => ({ text: w.w, start: begins[i], end: begins[i + 1] ?? stop })) }
  })
  const out: Placed[] = []
  for (let i = 0; i < rough.length; i++) {
    const r = rough[i], before = out.at(-1)?.end ?? 0
    if (r) { const start = Math.max(r.start, out.at(-1)?.start ?? 0); out.push({ ...r, start, end: Math.max(r.end, start + 0.1) }); continue }
    let j = i
    while (j < rough.length && !rough[j]) j++
    const until = Math.max(before + 0.2 * (j - i), rough[j]?.start ?? Math.max(end, before + 2 * (j - i))), step = (until - before) / (j - i)
    for (; i < j; i++) { const start = out.length ? out.at(-1)!.end : before, n = Math.max(1, text[i].length); out.push({ start, end: start + step, sure: 0, words: text[i].map((w, q) => ({ text: w.w, start: start + (step * q) / n, end: start + (step * (q + 1)) / n })) }) }
    i--
  }
  // One line at a time: it ends when the next one begins.
  return out.map((l, i) => { const stop = Math.max(l.start + 0.05, Math.min(l.end, out[i + 1]?.start ?? Infinity)); return { ...l, end: stop, words: l.words.map((w) => ({ ...w, start: Math.min(w.start, stop), end: Math.min(w.end, stop) })) } })
}

/** Loudness for each second, 0 to 9 as one digit. */
export function loudness(mono: Float32Array, rate: number): string {
  const v: number[] = []
  for (let a = 0; a < mono.length; a += rate) { let s = 0; const b = Math.min(mono.length, a + rate); for (let i = Math.floor(a); i < b; i++) s += mono[i] * mono[i]; v.push(Math.sqrt(s / Math.max(1, b - a))) }
  const top = Math.max(1e-4, ...v)
  return v.map((x) => Math.round((x / top) * 9)).join('')
}
/** Breaks a line that is too wide at a space near the middle. */
export function halve(s: string): string {
  const spots = [...s.matchAll(/\s+/g)].map((m) => m.index), mid = s.length / 2, at = spots.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0]
  return at === undefined ? s : `${s.slice(0, at)}\n${s.slice(at).trimStart()}`
}
