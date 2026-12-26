import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { addDrawing, pickLetters, say, setTool, useUi } from '../actions'
import { FOCAL, poseOf, type View } from '../engine/camera'
import { withBits } from '../engine/bits'
import { propAt, withProp } from '../engine/keyframes'
import { node, refit, sample, scaleNodes, smooth } from '../engine/pen'
import { letterBoxes } from '../engine/render'
import type { PathNode, Project, ShapeLayer, TextLayer } from '../engine/types'
import { endGesture, updateLayers } from '../store'

const DEG = Math.PI / 180
type Pt = { x: number; y: number }
/** The place in the scene, at depth 0, that lies under a point of the frame. */
export function sceneAt(v: View, W: number, H: number, q: Pt): Pt {
  const cam = (v.zoom * FOCAL) / Math.max(40, FOCAL - v.z), a = v.rotation * DEG, dx = (q.x - W / 2) / cam, dy = (q.y - H / 2) / cam
  return { x: v.x + dx * Math.cos(a) - dy * Math.sin(a), y: v.y + dx * Math.sin(a) + dy * Math.cos(a) }
}
/** Pointer position in the coordinates of an SVG group. */
const inside = (g: SVGGElement, e: { clientX: number; clientY: number }) => new DOMPoint(e.clientX, e.clientY).matrixTransform(g.getScreenCTM()!.inverse())
const line = (ns: PathNode[], closed: boolean) => sample(ns, closed).join(' ')

/** Group with the coordinates of a layer's own content. `size` turns screen pixels into them. */
function spaceOf(p: Project, l: TextLayer | ShapeLayer, time: number, view: View, k: number) {
  const q = poseOf(p, l, time, view), t = time - l.start
  if (!q) return null
  const sx = propAt(l, 'sx', t), sy = propAt(l, 'sy', t), s = Math.abs(q.s) || 1
  return { transform: `translate(${q.x} ${q.y}) rotate(${q.r}) scale(${q.s}) skewX(${-propAt(l, 'skew', t)}) scale(${sx || 1} ${sy || 1})`, size: 1 / (k * s * Math.max(0.05, Math.sqrt(Math.abs(sx * sy)))) }
}

/** Boxes around the letters of a text. A click picks one, dragging moves all picked ones. */
export function LetterTool({ p, l, time, view, k, grip }: { p: Project; l: TextLayer; time: number; view: View; k: number; grip: number }) {
  const g = useRef<SVGGElement>(null), drag = useRef<{ mode: 'move' | 'turn' | 'size'; x: number; y: number; cx: number; cy: number; a: number; orig: TextLayer; ids: number[] } | null>(null)
  const { picked } = useUi(), space = spaceOf(p, l, time, view, k), t = time - l.start
  if (!space) return null
  const u = space.size, boxes = letterBoxes(l, t), at = (i: number, name: string) => propAt(l, `bits.${i}.${name}`, t)
  const place = (i: number) => { const b = boxes[i], on = !!l.bits[i]; return { x: b.x + b.w / 2 + (on ? at(i, 'x') : 0), y: b.y + b.h / 2 + (on ? at(i, 'y') : 0), r: on ? at(i, 'rotation') : 0, s: on ? at(i, 'scale') : 1 } }
  const start = (e: PE, mode: 'move' | 'turn' | 'size', i: number) => {
    if (e.button) return
    e.stopPropagation()
    let ids = picked
    if (mode === 'move') { ids = e.shiftKey ? (picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i]) : picked.includes(i) ? picked : [i]; pickLetters(ids) }
    if (!ids.length || l.locked) return
    g.current!.setPointerCapture(e.pointerId)
    const q = inside(g.current!, e), c = place(i), f = boxes[i].spot, a = f?.a ?? 0
    // The center of the letter in the coordinates of the layer; on a curve the letter has its own axes.
    const rx = c.x - (f ? boxes[i].x + boxes[i].w / 2 : 0), cx = f ? f.x + rx * Math.cos(a) - c.y * Math.sin(a) : c.x, cy = f ? f.y + rx * Math.sin(a) + c.y * Math.cos(a) : c.y
    drag.current = { mode, x: q.x, y: q.y, cx, cy, a, orig: withBits(l, ids), ids }
  }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const q = inside(g.current!, e)
    if (Math.hypot(q.x - d.x, q.y - d.y) < 3 * u) return
    const turn = (Math.atan2(q.y - d.cy, q.x - d.cx) - Math.atan2(d.y - d.cy, d.x - d.cx)) / DEG, f = Math.hypot(q.x - d.cx, q.y - d.cy) / Math.max(1, Math.hypot(d.x - d.cx, d.y - d.cy))
    updateLayers([l.id], () => d.ids.reduce<TextLayer>((x, i) => {
      const was = (n: string) => propAt(d.orig, `bits.${i}.${n}`, t), put = (o: TextLayer, n: string, v: number) => withProp<string, TextLayer>(o, `bits.${i}.${n}`, t, v)
      if (d.mode === 'turn') { const r = was('rotation') + (turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn); return put(x, 'rotation', e.shiftKey ? Math.round(r / 15) * 15 : Math.round(r * 10) / 10) }
      if (d.mode === 'size') return put(x, 'scale', Math.max(0.05, Number((was('scale') * f).toFixed(3))))
      const a = -(boxes[i].spot?.a ?? 0), dx = q.x - d.x, dy = q.y - d.y
      return put(put(x, 'x', Math.round(was('x') + dx * Math.cos(a) - dy * Math.sin(a))), 'y', Math.round(was('y') + dx * Math.sin(a) + dy * Math.cos(a)))
    }, d.orig), 'letters')
  }
  const up = () => { drag.current = null; endGesture() }
  return (
    <g ref={g} className="letters" transform={space.transform} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {boxes.map((b, i) => {
        const c = place(i), on = picked.includes(i), last = on && picked.at(-1) === i, h = (grip * u) / (Math.abs(c.s) || 1), f = b.spot
        return (
          <g key={i} transform={`${f ? `translate(${f.x} ${f.y}) rotate(${f.a / DEG}) translate(${-(b.x + b.w / 2)} 0) ` : ''}translate(${c.x} ${c.y}) rotate(${c.r}) scale(${c.s || 0.05})`}>
            <rect className={on ? 'lbox on' : 'lbox'} x={-b.w / 2} y={-b.h / 2} width={b.w} height={b.h} onPointerDown={(e) => start(e, 'move', i)} />
            {last && !l.locked && <>
              <line className="edge" x1={0} x2={0} y1={-b.h / 2} y2={-b.h / 2 - h * 2.4} />
              <circle className="grip" cx={0} cy={-b.h / 2 - h * 2.4} r={h * 0.6} style={{ cursor: 'grab' }} onPointerDown={(e) => start(e, 'turn', i)}><title>Turn</title></circle>
              <rect className="grip" x={b.w / 2 - h / 2} y={b.h / 2 - h / 2} width={h} height={h} style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => start(e, 'size', i)}><title>Size</title></rect>
            </>}
          </g>
        )
      })}
    </g>
  )
}

/** The points of a drawing with their handles. */
export function PointTool({ p, l, time, view, k, grip }: { p: Project; l: ShapeLayer; time: number; view: View; k: number; grip: number }) {
  const g = useRef<SVGGElement>(null), drag = useRef<{ i: number; part: 'at' | 'in' | 'out'; x: number; y: number; from: PathNode[]; moved: boolean } | null>(null)
  const [on, setOn] = useState(-1), space = spaceOf(p, l, time, view, k)
  const change = (fn: (ns: PathNode[]) => PathNode[], tag = '', fit = false) => updateLayers([l.id], (x) => { if (x.type !== 'shape') return x; const next = { ...x, nodes: scaleNodes(fn(scaleNodes(x.nodes, x.w, x.h)), 1 / x.w, 1 / x.h) }; return fit ? refit(next) : next }, tag)
  const remove = (i: number) => { if (l.nodes.length > 2) { change((ns) => ns.filter((_, j) => j !== i), '', true); setOn(-1) } else say('A drawing needs two points.', true) }
  useEffect(() => {
    if (on < 0 || l.locked) return
    const key = (e: KeyboardEvent) => { if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as HTMLElement).matches('input, textarea, select')) { e.preventDefault(); e.stopImmediatePropagation(); remove(on) } }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  })
  if (!space) return null
  const ns = scaleNodes(l.nodes, l.w, l.h), u = space.size, r = grip * 0.6 * u
  const start = (e: PE, i: number, part: 'at' | 'in' | 'out') => {
    if (e.button) return
    e.stopPropagation()
    if (l.locked) return
    setOn(i)
    g.current!.setPointerCapture(e.pointerId)
    const q = inside(g.current!, e)
    drag.current = { i, part, x: q.x, y: q.y, from: ns, moved: false }
  }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    e.stopPropagation()
    const q = inside(g.current!, e), dx = q.x - d.x, dy = q.y - d.y
    if (!d.moved && Math.hypot(dx, dy) < 3 * u) return
    d.moved = true
    change(() => d.from.map((n, i) => {
      if (i !== d.i) return n
      if (d.part === 'at') return { ...n, x: n.x + dx, y: n.y + dy }
      const x = (d.part === 'in' ? n.ix : n.ox) + dx, y = (d.part === 'in' ? n.iy : n.oy) + dy, a = Math.hypot(x, y) || 1, other = d.part === 'in' ? Math.hypot(n.ox, n.oy) : Math.hypot(n.ix, n.iy)
      // The opposite handle turns along, so the line stays smooth. Alt breaks it.
      const back = e.altKey || !other ? null : { x: (-x / a) * other, y: (-y / a) * other }
      return d.part === 'in' ? { ...n, ix: x, iy: y, ...(back && { ox: back.x, oy: back.y }) } : { ...n, ox: x, oy: y, ...(back && { ix: back.x, iy: back.y }) }
    }), 'points')
  }
  const up = () => { if (drag.current?.moved) change((q) => q, 'points', true); drag.current = null; endGesture() }
  /** A corner becomes round and a round point a corner. */
  const bend = (i: number) => change((q) => q.map((n, j) => {
    if (j !== i) return n
    if (n.ix || n.iy || n.ox || n.oy) return node(n.x, n.y)
    const a = q[i - 1] ?? (l.closed ? q[q.length - 1] : n), b = q[i + 1] ?? (l.closed ? q[0] : n), x = (b.x - a.x) / 6, y = (b.y - a.y) / 6
    return node(n.x, n.y, { ix: -x, iy: -y, ox: x, oy: y })
  }), '', true)
  /** A new point in the middle of a side, without a change of the line. */
  const insert = (i: number) => {
    change((q) => {
      const a = q[i], b = q[(i + 1) % q.length], m = (v: number, w: number) => (v + w) / 2
      const p0 = [a.x, a.y], p1 = [a.x + a.ox, a.y + a.oy], p2 = [b.x + b.ix, b.y + b.iy], p3 = [b.x, b.y], mid = (v: number[], w: number[]) => [m(v[0], w[0]), m(v[1], w[1])]
      const q0 = mid(p0, p1), q1 = mid(p1, p2), q2 = mid(p2, p3), r0 = mid(q0, q1), r1 = mid(q1, q2), s = mid(r0, r1), flat = !a.ox && !a.oy && !b.ix && !b.iy
      const out = q.map((n) => ({ ...n }))
      if (!flat) { out[i] = { ...a, ox: q0[0] - a.x, oy: q0[1] - a.y }; const j = (i + 1) % q.length; out[j] = { ...out[j], ix: q2[0] - b.x, iy: q2[1] - b.y } }
      out.splice(i + 1, 0, flat ? node(s[0], s[1]) : node(s[0], s[1], { ix: r0[0] - s[0], iy: r0[1] - s[1], ox: r1[0] - s[0], oy: r1[1] - s[1] }))
      return out
    })
    setOn(i + 1)
  }
  return (
    <g ref={g} className="points" transform={space.transform} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => e.stopPropagation()}>
      <polyline className="trail" points={line(ns, l.closed)} />
      {ns.slice(0, l.closed ? undefined : -1).map((a, i) => { const s = sample([a, ns[(i + 1) % ns.length]], false, 8), c = s.length === 2 ? [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2] : s[4]; return <circle key={`m${i}`} className="addpt" cx={c[0]} cy={c[1]} r={r * 0.7} onPointerDown={(e) => { if (e.button) return; e.stopPropagation(); if (!l.locked) insert(i) }}><title>Add a point here</title></circle> })}
      {ns.map((n, i) => (
        <g key={i}>
          {on === i && ([['in', n.ix, n.iy], ['out', n.ox, n.oy]] as const).map(([part, x, y]) => (x || y ? <g key={part}><line className="edge" x1={n.x} y1={n.y} x2={n.x + x} y2={n.y + y} /><circle className="grip pt" cx={n.x + x} cy={n.y + y} r={r * 0.85} onPointerDown={(e) => start(e, i, part)} /></g> : null))}
          <rect className={`grip${on === i ? ' on' : ''}`} x={n.x - r} y={n.y - r} width={r * 2} height={r * 2} onPointerDown={(e) => start(e, i, 'at')} onDoubleClick={() => { if (!l.locked) bend(i) }}><title>Drag to move, double-click for round or sharp, Del removes it</title></rect>
        </g>
      ))}
    </g>
  )
}

/** Makes new drawings: "pen" sets points by clicks, "draw" follows the hand. */
export function PenTool({ mode, W, H, view, k }: { mode: 'pen' | 'draw'; W: number; H: number; view: View; k: number }) {
  const g = useRef<SVGGElement>(null), [ns, setNs] = useState<PathNode[]>([]), [free, setFree] = useState<[number, number][]>([]), [tip, setTip] = useState<Pt | null>(null), held = useRef(false)
  const near = 11 / k
  const finish = (list: PathNode[], closed: boolean) => {
    setNs([])
    setFree([])
    if (list.length < 2) return
    const to = (x: number, y: number) => sceneAt(view, W, H, { x, y })
    addDrawing(list.map((n) => { const c = to(n.x, n.y), i = to(n.x + n.ix, n.y + n.iy), o = to(n.x + n.ox, n.y + n.oy); return { x: c.x, y: c.y, ix: n.ix || n.iy ? i.x - c.x : 0, iy: n.ix || n.iy ? i.y - c.y : 0, ox: n.ox || n.oy ? o.x - c.x : 0, oy: n.ox || n.oy ? o.y - c.y : 0 } }), closed && list.length > 2, mode === 'pen')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea, select')) return
      if (e.key === 'Escape' || e.key === 'Enter') { if (ns.length > 1) finish(ns, false); else { setNs([]); setTool('') } } else if (e.key === 'Backspace' && ns.length) setNs(ns.slice(0, -1)); else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  })
  const down = (e: PE) => {
    if (e.button) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const q = inside(g.current!, e)
    held.current = true
    if (mode === 'draw') { setFree([[q.x, q.y]]); return }
    const first = ns[0], last = ns.at(-1)
    if (ns.length > 2 && Math.hypot(q.x - first.x, q.y - first.y) < near) { held.current = false; finish(ns, true); return }
    if (last && Math.hypot(q.x - last.x, q.y - last.y) < near / 2) { held.current = false; finish(ns, false); return }
    setNs([...ns, node(q.x, q.y)])
  }
  const move = (e: PE) => {
    const q = inside(g.current!, e)
    setTip({ x: q.x, y: q.y })
    if (!held.current) return
    if (mode === 'draw') { setFree((f) => (f.length && Math.hypot(q.x - f[f.length - 1][0], q.y - f[f.length - 1][1]) < 1.5 / k ? f : [...f, [q.x, q.y]])); return }
    setNs((list) => { const n = list.at(-1); if (!n || Math.hypot(q.x - n.x, q.y - n.y) < 4 / k) return list; return [...list.slice(0, -1), { ...n, ox: q.x - n.x, oy: q.y - n.y, ix: n.x - q.x, iy: n.y - q.y }] })
  }
  const up = () => {
    if (!held.current) return
    held.current = false
    if (mode !== 'draw') return
    const a = free[0], b = free.at(-1)
    if (!a || !b || free.length < 3) { setFree([]); return }
    const closed = free.length > 8 && Math.hypot(a[0] - b[0], a[1] - b[1]) < near * 1.6
    finish(smooth(free, closed, 2.2 / k), closed)
  }
  const last = ns.at(-1), r = 4 / k, hot = ns.length > 2 && tip && Math.hypot(tip.x - ns[0].x, tip.y - ns[0].y) < near
  return (
    <g ref={g} className="pen" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (ns.length > 1) finish(ns, false) }}>
      <rect x={-W * 2} y={-H * 2} width={W * 5} height={H * 5} fill="transparent" />
      {free.length > 1 && <polyline className="ink" points={free.join(' ')} />}
      {ns.length > 0 && <>
        <polyline className="ink" points={line(tip && !held.current ? [...ns, node(tip.x, tip.y)] : ns, false)} />
        {last && (last.ox || last.oy) ? <line className="edge" x1={last.x + last.ix} y1={last.y + last.iy} x2={last.x + last.ox} y2={last.y + last.oy} /> : null}
        {ns.map((n, i) => <rect key={i} className="grip" x={n.x - r} y={n.y - r} width={r * 2} height={r * 2} />)}
        {hot && <circle className="grip pt" cx={ns[0].x} cy={ns[0].y} r={r * 1.8} />}
      </>}
    </g>
  )
}
/** What the current tool wants, shown over the preview. */
export const TOOL_HELP = {
  pen: 'Click for corners, drag for curves. Click the first point to close, Enter to end.', draw: 'Draw with the pointer. End where you began to close the shape. Esc stops.',
  letters: 'Click a letter, Shift+click for more. Drag to move, round handle to turn, square handle to size.', points: 'Drag points. Double-click for round or sharp, small dots add a point, Del removes it.',
}
