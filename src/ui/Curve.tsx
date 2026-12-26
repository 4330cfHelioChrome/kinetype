import { useRef } from 'react'
import { easeText, easing, FAMILIES, parseEase, type EaseDir, type EaseFamily } from '../engine/easing'
import { saveLibrary, useLibrary } from '../library'
import { endGesture } from '../store'
import { Num, Pick, Seg } from './fields'

const pathOf = (ease: string, n = 100) => { const f = easing(ease); return Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${(i / n) * 100} ${(100 - f(i / n) * 100).toFixed(2)}`).join('') }

/** Easing editor: family, direction, one slider per setting, and a curve with handles for the custom shape. */
export function Ease({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const e = parseEase(value), f = FAMILIES[e.family], b = e.family === 'bezier' ? e.v : null
  const svg = useRef<SVGSVGElement>(null), drag = useRef(-1), curves = useLibrary().curves
  const set = (i: number, v: number) => onChange(easeText({ ...e, v: e.v.map((x, j) => (j === i ? v : x)) }))
  const move = (ev: React.PointerEvent) => {
    if (drag.current < 0 || !b) return
    const m = svg.current!.getScreenCTM()!.inverse(), p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m), v = [...b]
    v[drag.current] = Math.round(Math.min(1, Math.max(0, p.x / 100)) * 100) / 100
    v[drag.current + 1] = Math.round(Math.min(1.4, Math.max(-0.4, 1 - p.y / 100)) * 100) / 100
    onChange(easeText({ ...e, v }))
  }
  const text = easeText(e)
  return (
    <>
      <Pick label="Easing" wide value={e.family} options={Object.entries(FAMILIES).map(([id, q]): [string, string] => [id, q.name])}
        onChange={(v) => { const family = v as EaseFamily; onChange(easeText({ family, dir: e.dir, v: FAMILIES[family].params.map((q) => q.def) })) }} />
      {f.dirs && <div className="wide"><Seg<EaseDir> label="Direction" value={e.dir} options={[['in', 'In'], ['out', 'Out'], ['inOut', 'In-out']]} onChange={(dir) => onChange(easeText({ ...e, dir }))} /></div>}
      {b ? f.params.map((q, i) => <Num key={q.label} label={q.label} value={b[i]} step={q.step} min={q.min} max={q.max} onChange={(v) => set(i, v)} />) : f.params.map((q, i) => (
        <div className="wide slide" key={q.label}>
          <Num label={q.label} value={e.v[i]} step={q.step} min={q.min} max={q.max} onChange={(v) => set(i, v)} />
          <input type="range" aria-label={`${q.label} slider`} min={q.min} max={q.max} step={q.step} value={e.v[i]} onChange={(ev) => set(i, Number(ev.target.value))} onPointerUp={endGesture} />
        </div>
      ))}
      <svg ref={svg} className="curve" viewBox="-20 -45 140 190" onPointerMove={move} onPointerUp={() => { drag.current = -1; endGesture() }}>
        <rect x="0" y="0" width="100" height="100" className="cbox" />
        <path d={pathOf(value)} className="cline" />
        {b && [0, 2].map((i) => (
          <g key={i}>
            <line x1={i ? 100 : 0} y1={i ? 0 : 100} x2={b[i] * 100} y2={100 - b[i + 1] * 100} className="carm" />
            <circle cx={b[i] * 100} cy={100 - b[i + 1] * 100} r="5" className="cdot" onPointerDown={(ev) => { svg.current!.setPointerCapture(ev.pointerId); drag.current = i }} />
          </g>
        ))}
        <circle r="3" className="cball"><animate attributeName="cx" values="110;110" dur="1.6s" repeatCount="indefinite" /><animate attributeName="cy" dur="1.6s" repeatCount="indefinite" values={ballOf(value)} /></circle>
      </svg>
      <div className="wide curves">
        {curves.map((c) => (
          <span key={c} className={c === text ? 'on' : ''}>
            <button type="button" title={`Use ${c}`} onClick={() => onChange(c)}><svg viewBox="-8 -25 116 150"><path d={pathOf(c, 30)} /></svg></button>
            <button type="button" className="del" aria-label={`Delete saved curve ${c}`} onClick={() => saveLibrary({ curves: curves.filter((x) => x !== c) })}>✕</button>
          </span>
        ))}
        <button type="button" className="mini" disabled={curves.includes(text)} title="Keep this curve for later, in every project" onClick={() => saveLibrary({ curves: [...curves, text] })}>Save curve</button>
      </div>
    </>
  )
}
/** The dot beside the curve moves the way the easing does, then waits a moment. */
const ballOf = (ease: string) => { const f = easing(ease); return [...Array.from({ length: 41 }, (_, i) => (100 - f(i / 40) * 100).toFixed(1)), ...Array(12).fill('0')].join(';') }
