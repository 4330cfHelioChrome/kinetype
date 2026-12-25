import { useRef } from 'react'
import { easing, EASING_LABELS, parseBezier } from '../engine/easing'
import { endGesture } from '../store'
import { Pick } from './fields'

/** Easing picker. "Custom curve" shows two handles to drag. */
export function Ease({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const b = parseBezier(value), svg = useRef<SVGSVGElement>(null), drag = useRef(-1)
  const fn = easing(value), path = Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${(i / 60) * 100} ${100 - fn(i / 60) * 100}`).join('')
  const move = (e: React.PointerEvent) => {
    if (drag.current < 0 || !b) return
    const r = svg.current!.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 140 - 20, y = ((e.clientY - r.top) / r.height) * 180 - 40
    const v = [...b]
    v[drag.current] = Math.round(Math.min(1, Math.max(0, x / 100)) * 100) / 100
    v[drag.current + 1] = Math.round(Math.min(1.4, Math.max(-0.4, 1 - y / 100)) * 100) / 100
    onChange(`bezier(${v.join(',')})`)
  }
  return (
    <>
      <Pick label="Easing" wide value={b ? 'custom' : value} onChange={(v) => onChange(v === 'custom' ? 'bezier(0.65,0,0.35,1)' : v)} options={[...Object.entries(EASING_LABELS), ['custom', 'Custom curve']]} />
      <svg ref={svg} className="curve" viewBox="-20 -40 140 180" onPointerMove={move} onPointerUp={() => { drag.current = -1; endGesture() }}>
        <rect x="0" y="0" width="100" height="100" className="cbox" />
        <path d={path} className="cline" />
        {b && [0, 2].map((i) => (
          <g key={i}>
            <line x1={i ? 100 : 0} y1={i ? 0 : 100} x2={b[i] * 100} y2={100 - b[i + 1] * 100} className="carm" />
            <circle cx={b[i] * 100} cy={100 - b[i + 1] * 100} r="4.5" className="cdot" onPointerDown={(e) => { svg.current!.setPointerCapture(e.pointerId); drag.current = i }} />
          </g>
        ))}
      </svg>
    </>
  )
}
