import { easing } from './easing'
import type { Counter, TextLayer } from './types'

export const COUNTER: Counter = { from: 0, to: 100, delay: 0, duration: 2, ease: 'power(out,3)', decimals: 0, format: 'comma' }

const pad = (n: number) => String(n).padStart(2, '0')
/** What the counter shows t seconds after the start of the layer. */
export function counterText(c: Counter, t: number): string {
  const p = Math.min(1, Math.max(0, (t - c.delay) / Math.max(1e-4, c.duration))), v = c.from + (c.to - c.from) * (p >= 1 ? 1 : easing(c.ease)(p))
  const digits = Math.min(6, Math.max(0, Math.round(c.decimals)))
  if (c.format === 'clock') {
    // Rounded first, so that 59.9 becomes 1:00 and never 0:60.
    const k = 10 ** digits, all = Math.round(Math.max(0, v) * k), s = Math.floor(all / k), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
    return `${h ? `${h}:${pad(m)}` : m}:${pad(s % 60)}${digits ? `.${String(all % k).padStart(digits, '0')}` : ''}`
  }
  const s = v.toFixed(digits), n = Number(s) === 0 ? s.replace('-', '') : s
  return c.format === 'comma' ? n.replace(/^(-?\d+)/, (d) => d.replace(/\B(?=(\d{3})+$)/g, ',')) : n
}

/** The layer with the text it shows at time t: {n} filled in and letters in the chosen case. */
export function shown(l: TextLayer, t: number): TextLayer {
  let text = l.text
  if (l.counter && text.includes('{n}')) text = text.replaceAll('{n}', counterText(l.counter, t))
  if (l.letters === 'upper') text = text.toLocaleUpperCase()
  else if (l.letters === 'lower') text = text.toLocaleLowerCase()
  return text === l.text ? l : { ...l, text }
}
