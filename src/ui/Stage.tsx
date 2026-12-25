import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { focusText } from '../actions'
import { propAt, withProp } from '../engine/keyframes'
import { layerBox, renderFrame } from '../engine/render'
import type { Layer } from '../engine/types'
import { images, loadAssets, loadFonts, onMedia } from '../media'
import { isPlaying, now, subscribe as onPlayer, usePlayer } from '../player'
import { endGesture, get, project, select, subscribe as onStore, updateLayers, useStore } from '../store'

/** Layer transform at the playhead, in project pixels. */
function pose(l: Layer, time: number) {
  const t = time - l.start, p = project()
  return { x: p.width / 2 + propAt(l, 'x', t), y: p.height / 2 + propAt(l, 'y', t), r: propAt(l, 'rotation', t), s: propAt(l, 'scale', t), box: layerBox(l, t) }
}
const live = (l: Layer, t: number) => l.visible && t >= l.start && t < l.end

function hit(x: number, y: number): Layer | undefined {
  const t = now()
  return project().layers.findLast((l) => {
    if (!live(l, t) || l.locked) return false
    const { x: cx, y: cy, r, s, box } = pose(l, t), a = (-r * Math.PI) / 180, dx = x - cx, dy = y - cy
    const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / (s || 1), ly = (dx * Math.sin(a) + dy * Math.cos(a)) / (s || 1), pad = l.type === 'shape' && l.shape === 'line' ? 12 : 0
    return lx >= box.x - pad && lx <= box.x + box.w + pad && ly >= box.y - pad && ly <= box.y + box.h + pad
  })
}

export function Stage() {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const W = useStore((s) => s.project.width), H = useStore((s) => s.project.height)
  const [k, setK] = useState(0.3)
  const [safe, setSafe] = useState(false)

  useEffect(() => {
    const el = host.current!
    const fit = () => setK(Math.max(0.02, Math.min((el.clientWidth - 40) / W, (el.clientHeight - 40) / H)))
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    fit()
    return () => ro.disconnect()
  }, [W, H])

  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext('2d')!, px = k * Math.min(devicePixelRatio, 2)
    c.width = Math.round(W * px)
    c.height = Math.round(H * px)
    let queued = 0
    const draw = () => { queued = 0; renderFrame(ctx, project(), now(), px, images) }
    const ask = () => { queued ||= requestAnimationFrame(draw) }
    let seen: unknown = null
    const sync = () => {
      if (project() !== seen) { seen = project(); void loadAssets(project()); void loadFonts(project()) }
      ask()
    }
    sync()
    draw()
    const off = [onStore(sync), onPlayer(ask), onMedia(ask)]
    return () => { off.forEach((f) => f()); cancelAnimationFrame(queued) }
  }, [k, W, H])

  const bgType = useStore((s) => s.project.background.type)
  return (
    <div className="stage" ref={host}>
      <div className={`frame${bgType === 'transparent' ? ' checker' : ''}`} style={{ width: W * k, height: H * k }}>
        <canvas ref={canvas} style={{ width: W * k, height: H * k }} />
        <Overlay k={k} W={W} H={H} safe={safe} />
      </div>
      <span className="corner">{W} × {H} · {Math.round(k * 100)}%</span>
      <button type="button" className="corner right" aria-pressed={safe} onClick={() => setSafe(!safe)}>Safe area</button>
    </div>
  )
}

type Drag = { mode: 'move' | 'scale' | 'rotate'; x: number; y: number; orig: Layer[]; cx: number; cy: number; moved: boolean }

function Overlay({ k, W, H, safe }: { k: number; W: number; H: number; safe: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [guide, setGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false })
  const time = usePlayer((s) => s.time)
  const selected = useStore((s) => s.selected), layers = useStore((s) => s.project.layers)
  const [, redraw] = useState(0)
  useEffect(() => onMedia(() => redraw((n) => n + 1)), [])

  const at = (e: { clientX: number; clientY: number }) => { const r = svg.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } }
  const begin = (e: PE, mode: Drag['mode'], centre?: { x: number; y: number }) => {
    e.stopPropagation()
    svg.current!.setPointerCapture(e.pointerId)
    const p = at(e)
    drag.current = { mode, ...p, orig: get().project.layers.filter((l) => get().selected.includes(l.id)), cx: centre?.x ?? 0, cy: centre?.y ?? 0, moved: false }
  }
  const down = (e: PE) => {
    if (e.button) return
    const p = at(e), l = hit(p.x, p.y)
    if (!l) { if (!e.shiftKey) select([]); return }
    const cur = get().selected
    if (e.shiftKey) select(cur.includes(l.id) ? cur.filter((i) => i !== l.id) : [...cur, l.id])
    else if (!cur.includes(l.id)) select([l.id])
    if (!isPlaying()) begin(e, 'move')
  }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    const p = at(e), t = now()
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) * k < 3) return
    d.moved = true
    const from = (id: string) => d.orig.find((l) => l.id === id)!
    const ids = d.orig.map((l) => l.id)
    if (d.mode === 'move') {
      let dx = p.x - d.x, dy = p.y - d.y
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      const first = d.orig[0], x0 = propAt(first, 'x', t - first.start), y0 = propAt(first, 'y', t - first.start), near = 7 / k
      const sx = !e.altKey && Math.abs(x0 + dx) < near, sy = !e.altKey && Math.abs(y0 + dy) < near
      if (sx) dx = -x0
      if (sy) dy = -y0
      setGuide({ x: sx, y: sy })
      updateLayers(ids, (l) => { const o = from(l.id), lt = t - o.start; return withProp(withProp(o, 'x', lt, Math.round(propAt(o, 'x', lt) + dx)), 'y', lt, Math.round(propAt(o, 'y', lt) + dy)) }, 'stage')
    } else if (d.mode === 'scale') {
      const f = Math.hypot(p.x - d.cx, p.y - d.cy) / Math.max(1, Math.hypot(d.x - d.cx, d.y - d.cy))
      updateLayers(ids, (l) => { const o = from(l.id), lt = t - o.start; return withProp(o, 'scale', lt, Math.max(0.01, Number((propAt(o, 'scale', lt) * f).toFixed(3)))) }, 'stage')
    } else {
      const turn = ((Math.atan2(p.y - d.cy, p.x - d.cx) - Math.atan2(d.y - d.cy, d.x - d.cx)) * 180) / Math.PI
      updateLayers(ids, (l) => {
        const o = from(l.id), lt = t - o.start
        let r = propAt(o, 'rotation', lt) + (turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn)
        r = e.shiftKey ? Math.round(r / 15) * 15 : Math.round(r * 10) / 10
        return withProp(o, 'rotation', lt, r)
      }, 'stage')
    }
  }
  const up = () => { drag.current = null; setGuide({ x: false, y: false }); endGesture() }

  const h = 9 / k
  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDoubleClick={(e) => { const p = at(e); if (hit(p.x, p.y)?.type === 'text') focusText() }}>
      <rect x={-4000} y={-4000} width={W + 8000} height={H + 8000} fill="transparent" />
      {safe && <g className="safe"><rect x={W * 0.05} y={H * 0.05} width={W * 0.9} height={H * 0.9} /><rect x={W * 0.1} y={H * 0.1} width={W * 0.8} height={H * 0.8} /></g>}
      {guide.x && <line className="guide" x1={W / 2} x2={W / 2} y1={0} y2={H} />}
      {guide.y && <line className="guide" y1={H / 2} y2={H / 2} x1={0} x2={W} />}
      {layers.filter((l) => selected.includes(l.id) && live(l, time)).map((l) => {
        const { x, y, r, s, box } = pose(l, time), b = { x: box.x * s, y: box.y * s, w: box.w * s, h: box.h * s }
        return (
          <g key={l.id} className="sel" transform={`translate(${x} ${y}) rotate(${r})`}>
            <rect className="edge" x={b.x} y={b.y} width={Math.max(0, b.w)} height={Math.max(0, b.h)} />
            {!l.locked && <>
              <line className="edge" x1={b.x + b.w / 2} x2={b.x + b.w / 2} y1={b.y} y2={b.y - 24 / k} />
              <circle className="grip" cx={b.x + b.w / 2} cy={b.y - 24 / k} r={h * 0.6} style={{ cursor: 'grab' }} onPointerDown={(e) => begin(e, 'rotate', { x, y })} />
              {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => (
                <rect key={`${i}${j}`} className="grip" x={b.x + b.w * i - h / 2} y={b.y + b.h * j - h / 2} width={h} height={h} style={{ cursor: i === j ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(e) => begin(e, 'scale', { x, y })} />
              ))}
            </>}
          </g>
        )
      })}
    </svg>
  )
}
