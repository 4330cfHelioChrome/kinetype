/**
 * Plays sound faster or slower without changing its pitch. Overlapping pieces are taken from the source at the new speed; each is
 * moved a little to where it continues the piece before best, so that no hum or stutter appears (WSOLA).
 * All channels move together, so the stereo picture stays.
 */
export function stretch(input: Float32Array[], speed: number, rate: number): Float32Array<ArrayBuffer>[] {
  const n = input[0]?.length ?? 0, length = Math.max(0, Math.round(n / speed)), out = input.map(() => new Float32Array(length))
  if (!n || !length) return out
  const size = Math.round(rate * 0.05) & ~1, hop = size / 2, room = Math.round(rate * 0.012), step = Math.max(1, Math.round(rate / 12000))
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  let mono = input[0]
  if (input.length > 1) { mono = new Float32Array(n); for (const ch of input) for (let i = 0; i < n; i++) mono[i] += ch[i] }
  const at = (i: number) => (i >= 0 && i < n ? mono[i] : 0)
  /** Where the last piece would go on. */
  let follow = 0
  for (let k = 0; k * hop - hop < length; k++) {
    const to = k * hop - hop, ideal = Math.round((to + hop) * speed) - hop
    let from = ideal
    if (k > 0) {
      let best = -Infinity
      const like = (d: number) => { let sum = 0, power = 1e-9; for (let i = 0; i < hop; i += step) { const v = at(ideal + d + i); sum += v * at(follow + i); power += v * v } return sum / Math.sqrt(power) }
      let d0 = 0
      for (let d = -room; d <= room; d += step) { const v = like(d); if (v > best) { best = v; d0 = d } }
      from = ideal + d0
    }
    for (let c = 0; c < input.length; c++) {
      const src = input[c], dst = out[c]
      for (let i = Math.max(0, -to, -from); i < size && to + i < length && from + i < n; i++) dst[to + i] += src[from + i] * window[i]
    }
    follow = from + hop
  }
  return out
}
