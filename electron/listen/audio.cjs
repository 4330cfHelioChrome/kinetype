// Sound without any model: where somebody sings, and files inside a .tar.

/** Parts of a voice (one channel) that are separated by silence, as [start, end] in seconds. None is longer than `most`. */
function phrases(voice, rate, { gap = 0.45, most = 14, least = 0.25 } = {}) {
  const step = Math.round(rate * 0.02), n = Math.floor(voice.length / step), level = new Float32Array(n)
  for (let i = 0; i < n; i++) { let s = 0; for (let k = i * step; k < (i + 1) * step; k++) s += voice[k] * voice[k]; level[i] = Math.sqrt(s / step) }
  const loud = [...level].sort((a, b) => a - b)[Math.floor(n * 0.95)] ?? 0, floor = Math.max(0.006, loud * 0.1), at = (i) => i * step / rate
  // Smoothed over 60 ms, so that a click is no voice.
  const soft = (i) => ((level[i - 1] ?? 0) + level[i] + (level[i + 1] ?? 0)) / 3, on = (i) => soft(i) > floor, faint = Math.max(0.003, floor * 0.35), far = Math.round((0.5 * rate) / step)
  const found = []
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue
    const last = found.at(-1)
    if (last && at(i - last[1]) <= gap) last[1] = i + 1
    else found.push([i, i + 1])
  }
  // Voices fade in and out: what is faint still belongs to the phrase next to it.
  for (const [k, f] of found.entries()) {
    for (let q = 0; q < far && f[0] > (found[k - 1]?.[1] ?? 0) && soft(f[0] - 1) > faint; q++) f[0]--
    for (let q = 0; q < far && f[1] < (found[k + 1]?.[0] ?? n) && soft(f[1]) > faint; q++) f[1]++
  }
  const cut = ([a, b]) => {
    if (at(b - a) <= most) return [[a, b]]
    // At the quietest place, not close to an end.
    const edge = Math.min(Math.floor((b - a) / 4), Math.round(3 * rate / step))
    let q = a + edge
    for (let i = a + edge; i < b - edge; i++) if (level[i] < level[q]) q = i
    return [...cut([a, q]), ...cut([q, b])]
  }
  return found.filter(([a, b]) => at(b - a) >= least).flatMap(cut).map(([a, b]) => [at(a), Math.min(at(b), voice.length / rate)])
}

/** Goes through sound in pieces that overlap, and blends them. `work(channels)` returns channels of the same length. */
async function inPieces(channels, rate, work, progress = () => {}, seconds = 20, over = 1) {
  const n = channels[0].length, size = Math.round(seconds * rate), lap = Math.round(over * rate), out = new Float32Array(n)
  for (let a = 0; a < n; a += size) {
    const from = Math.max(0, a - lap), to = Math.min(n, a + size + lap), done = await work(channels.map((c) => c.subarray(from, to)))
    for (let i = from; i < to; i++) {
      let v = 0
      for (const c of done) v += c[i - from] ?? 0
      // Around every seam (a), the old piece fades out while the new one fades in.
      const up = a === 0 ? 1 : Math.min(1, (i - from) / (2 * lap)), down = a + size >= n ? 1 : Math.min(1, Math.max(0, (a + size + lap - i) / (2 * lap)))
      out[i] += (v / done.length) * up * down
    }
    progress(Math.min(1, (a + size) / n))
    // Lets the process notice that Kinetype was closed.
    await new Promise((ok) => setImmediate(ok))
  }
  return out
}

/** Reads a .tar from pieces of data. `open(name)` returns { write(data), end() }, or null to skip the file. */
function untar(open) {
  let head = Buffer.alloc(0), left = 0, pad = 0, file = null
  return async (data) => {
    while (data.length) {
      if (left) { const d = data.subarray(0, left); if (file) await file.write(d); left -= d.length; data = data.subarray(d.length); if (!left) { await file?.end(); file = null } } else if (pad) { const k = Math.min(pad, data.length); pad -= k; data = data.subarray(k) } else {
        const k = Math.min(512 - head.length, data.length)
        head = Buffer.concat([head, data.subarray(0, k)]); data = data.subarray(k)
        if (head.length < 512) return
        const word = (a, b) => head.toString('utf8', a, b).split('\0')[0], name = word(0, 100), size = parseInt(word(124, 136).trim(), 8) || 0, plain = head[156] === 48 || head[156] === 0
        head = Buffer.alloc(0)
        if (!name) continue
        left = size; pad = (512 - size % 512) % 512
        file = plain ? await open(name.split('/').pop()) : null
        if (!size) { await file?.end(); file = null }
      }
    }
  }
}
module.exports = { phrases, inPieces, untar }
