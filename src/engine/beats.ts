/** Finds onsets: moments where the energy rises clearly above its recent average. Returns times in seconds. */
export function detectBeats(samples: Float32Array, rate: number, sensitivity = 1.5, minGap = 0.22): number[] {
  const hop = Math.round(rate / 100)
  const n = Math.floor(samples.length / hop)
  const energy = new Float32Array(n)
  // One-pole low-pass at about 150 Hz: kick and bass carry the beat.
  const k = 1 - Math.exp((-2 * Math.PI * 150) / rate)
  let low = 0
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      low += k * (samples[j] - low)
      sum += low * low + samples[j] * samples[j] * 0.15
    }
    energy[i] = Math.sqrt(sum / hop)
  }
  const flux = new Float32Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    flux[i] = Math.max(0, energy[i] - (i > 1 ? energy[i - 2] : 0))
    peak = Math.max(peak, flux[i])
  }
  const out: number[] = []
  const span = 40
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - span), b = Math.min(n, i + span)
    let mean = 0
    for (let j = a; j < b; j++) mean += flux[j]
    mean /= b - a
    const top = flux[i] >= (flux[i - 1] ?? 0) && flux[i] > (flux[i + 1] ?? 0)
    if (top && flux[i] > mean * sensitivity && flux[i] > peak * 0.12 && (!out.length || i / 100 - out[out.length - 1] >= minGap)) out.push(i / 100)
  }
  return out
}

export function mixDown(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]
  const out = new Float32Array(channels[0].length)
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length
  return out
}

/** Peak per bucket, 0..1, for drawing the waveform. */
export function peaks(samples: Float32Array, buckets: number): Float32Array {
  const out = new Float32Array(buckets), step = samples.length / buckets
  for (let b = 0; b < buckets; b++) {
    let m = 0
    for (let i = Math.floor(b * step); i < Math.floor((b + 1) * step); i++) m = Math.max(m, Math.abs(samples[i]))
    out[b] = m
  }
  return out
}
