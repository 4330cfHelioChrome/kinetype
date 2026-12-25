export interface Cue { text: string; start: number | null; end: number | null }

const stamp = (m: string, s: string, f = '') => Number(m) * 60 + Number(s) + (f ? Number(f) / 10 ** f.length : 0)

/** Reads LRC, SRT or plain text (one line per cue). Cues without times get null. */
export function parseLyrics(src: string): Cue[] {
  const text = src.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const srt = /(?:(\d+):)?(\d+):(\d+)[,.](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[,.](\d+)/
  if (srt.test(text)) {
    return text.split(/\n\s*\n/).flatMap((block) => {
      const lines = block.trim().split('\n'), at = lines.findIndex((l) => srt.test(l))
      if (at < 0) return []
      const m = srt.exec(lines[at])!, body = lines.slice(at + 1).join('\n').replace(/<[^>]+>/g, '').trim()
      if (!body) return []
      return [{ text: body, start: Number(m[1] ?? 0) * 3600 + stamp(m[2], m[3], m[4]), end: Number(m[5] ?? 0) * 3600 + stamp(m[6], m[7], m[8]) }]
    })
  }
  const lrc = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g
  if (new RegExp(lrc.source).test(text)) {
    const offset = Number(/\[offset:\s*([+-]?\d+)\s*\]/i.exec(text)?.[1] ?? 0) / 1000
    const all = text.split('\n').flatMap((line) => {
      const body = line.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim()
      return [...line.matchAll(lrc)].map((m) => ({ text: body, start: Math.max(0, stamp(m[1], m[2], m[3]) - offset) }))
    }).sort((a, b) => a.start - b.start)
    // An empty timed line only marks where the previous one ends.
    return all.map((c, i) => ({ ...c, end: all[i + 1]?.start ?? null })).filter((c) => c.text)
  }
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ text: l, start: null, end: null }))
}

/** Gives every cue a start and an end inside `duration`. Untimed cues share the time evenly. */
export function timeCues(cues: Cue[], duration: number): { text: string; start: number; end: number }[] {
  const step = duration / Math.max(1, cues.length)
  const timed = cues.some((c) => c.start !== null)
  return cues.map((c, i) => {
    const start = timed ? c.start ?? 0 : i * step
    const end = timed ? c.end ?? cues[i + 1]?.start ?? start + 4 : (i + 1) * step
    return { text: c.text, start, end: Math.max(start + 0.1, end) }
  })
}
