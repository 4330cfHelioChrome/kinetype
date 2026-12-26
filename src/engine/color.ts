import type { Paint } from './types'

const parse = (c: string) => {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
/** Blend of two #rrggbb colors. Other notations switch halfway. */
export function mixColor(a: string, b: string, k: number): string {
  if (k <= 0) return a
  if (k >= 1) return b
  const p = parse(a), q = parse(b)
  return p && q ? `#${p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')}` : k < 0.5 ? a : b
}
/** Tells light colors from dark ones, for a second color that stands out. */
export const isLight = (c: string) => { const p = parse(c); return !p || p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11 > 150 }
export const mixPaint = (p: Paint, to: string, k: number): Paint => (k <= 0 ? p : { ...p, color: mixColor(p.color, to, k), color2: p.color2 && mixColor(p.color2, to, k), mid: p.mid?.map((s) => ({ ...s, color: mixColor(s.color, to, k) })) })
