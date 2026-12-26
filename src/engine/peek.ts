import type { Project } from './types'

/** A moment that shows a project well: when most layers are visible, in the middle of that stretch, so entrances are over. */
export function peekTime(p: Project): number {
  const ls = p.layers.filter((l) => l.visible && l.start < p.duration), cuts = [...new Set(ls.flatMap((l) => [l.start, Math.min(l.end, p.duration)]))].sort((a, b) => a - b)
  let best = 0, at = 0, long = 0
  for (let i = 0; i < cuts.length - 1; i++) {
    const mid = (cuts[i] + cuts[i + 1]) / 2, n = ls.filter((l) => l.start <= mid && l.end > mid).length, len = cuts[i + 1] - cuts[i]
    if (n > best || (n === best && len > long)) { best = n; at = mid; long = len }
  }
  return at
}
