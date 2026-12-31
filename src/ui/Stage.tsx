import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { addText, pickAudio, pickImage, setLeft, editParts, focusText, getTool, isMulti, setMulti, setTool, setScene, useUi } from '../actions'
import { isSound } from '../engine/clip'
import { drawOrder, FOCAL, poseOf, sceneBox, viewAt, type View } from '../engine/camera'
import { propAt, withProp } from '../engine/keyframes'
import { curveAt, layerBox, renderFrame } from '../engine/render'
import type { Camera, CamProp, Layer, TextPath } from '../engine/types'
import { images, loadAssets, loadFonts, onMedia } from '../media'
import { isPlaying, now, subscribe as onPlayer, usePlayer } from '../player'
import { openMenu } from './ContextMenu'
import { Icon } from './icons'
import { LetterTool, PenTool, PointTool, sceneAt, TOOL_HELP } from './StageTools'
import { cameraMenu, layerMenu, pickLayer, stageMenu } from './menus'
import { CAMERA, endGesture, get, project, select, subscribe as onStore, update, updateLayers, useStore } from '../store'

const live = (l: Layer, t: number) => l.visible && !isSound(l) && t >= l.start && t < l.end
const DEG = Math.PI / 180
const coarse = matchMedia('(pointer: coarse)').matches

/** Size of things at depth z, seen from the fixed viewpoint. */
const shrink = (z: number) => FOCAL / Math.max(40, FOCAL + z)

/** Fixed viewpoint that shows all layers and every place the camera goes. */
function sceneView(): View {
  const p = project(), b = sceneBox(p.layers.filter((l) => !l.pinned)), c = p.camera
  let x0 = Math.min(b.x, -p.width / 2), x1 = Math.max(b.x + b.w, p.width / 2), y0 = Math.min(b.y, -p.height / 2), y1 = Math.max(b.y + b.h, p.height / 2)
  for (const t of new Set(['x', 'y', 'zoom'].flatMap((k) => (c.tracks[k as CamProp] ?? []).map((q) => q.t)))) {
    const v = viewAt(c, t), f = shrink(v.z), w = (p.width / v.zoom / 2) * f, h = (p.height / v.zoom / 2) * f
    x0 = Math.min(x0, v.x * f - w); x1 = Math.max(x1, v.x * f + w); y0 = Math.min(y0, v.y * f - h); y1 = Math.max(y1, v.y * f + h)
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0, zoom: 0.9 * Math.min(p.width / (x1 - x0), p.height / (y1 - y0)), rotation: 0, dof: 0, focus: 0 }
}

const setCam = (fn: (c: Camera) => Camera, tag: string) => update((p) => ({ ...p, camera: fn(p.camera) }), tag)

export function Stage() {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const W = useStore((s) => s.project.width), H = useStore((s) => s.project.height), empty = useStore((s) => !s.project.layers.length), { scene, multi, tool } = useUi()
  const camSelected = useStore((s) => s.selected[0] === CAMERA)
  const [fit, setFit] = useState(0.3), [zoom, setZoom] = useState(1), [safe, setSafe] = useState(false), [path, setPath] = useState(true)
  const [wide, setWide] = useState<View | null>(null)
  const k = fit * zoom

  useEffect(() => {
    const el = host.current!
    // Room for the handles around the frame, less on a small screen.
    const measure = () => { const pad = Math.min(40, el.offsetWidth * 0.05, el.offsetHeight * 0.1); setFit(Math.max(0.02, Math.min((el.offsetWidth - pad) / W, (el.offsetHeight - pad) / H))) }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [W, H])
  useEffect(() => { setWide(scene ? sceneView() : null) }, [scene, W, H])

  useEffect(() => {
    const el = host.current!
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.min(12, Math.max(0.2, z * Math.exp(-e.deltaY * 0.002)))) }
      else if (get().selected[0] === CAMERA && !isPlaying()) {
        e.preventDefault()
        setCam((c) => withProp(c, 'zoom', now(), Number(Math.min(50, Math.max(0.01, propAt(c, 'zoom', now()) * Math.exp(-e.deltaY * 0.001))).toFixed(4))), 'camwheel')
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext('2d')!
    // A zoomed-in preview keeps a sane size: browsers refuse very large canvases.
    const px = Math.min(k * Math.min(devicePixelRatio, 2), 4096 / Math.max(W, H))
    c.width = Math.round(W * px)
    c.height = Math.round(H * px)
    let queued = 0
    const draw = () => { queued = 0; renderFrame(ctx, project(), now(), px, images, wide ?? undefined) }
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
  }, [k, W, H, wide])

  const bgType = useStore((s) => s.project.background.type)
  return (
    <div className="stagebox">
      <div className={`stage${camSelected ? ' cam' : ''}${zoom > 1 ? ' zoomed' : ''}`} ref={host}>
        <div className={`frame${bgType === 'transparent' ? ' checker' : ''}`} style={{ width: W * k, height: H * k }}>
          <canvas ref={canvas} style={{ width: W * k, height: H * k }} />
          <Overlay key="overlay" zoomed={zoom > 1} k={k} W={W} H={H} safe={safe} wide={wide} path={path} />
        </div>
      </div>
      {empty && !tool && <div className="begin"><p>What do you want to start with?</p><div className="row">
        <button type="button" onClick={() => addText()}><Icon name="text" />Text</button><button type="button" onClick={() => setLeft('templates')}><Icon name="library" />Template</button><button type="button" onClick={() => void pickImage()}><Icon name="image" />Image</button><button type="button" onClick={() => void pickAudio()}><Icon name="music" />Music</button>
      </div></div>}
      {tool && <div className="toolhelp"><span>{TOOL_HELP[tool]}</span><button type="button" onClick={() => setTool('')}>Done</button></div>}
      <div className="stagebar">
        <button type="button" title="Show what the camera sees" aria-pressed={!scene} onClick={() => setScene(false)}>Camera view</button>
        <button type="button" title="Show everything, with the camera's frame drawn in" aria-pressed={scene} onClick={() => { setScene(true); if (scene) setWide(sceneView()) }}>Whole scene</button>
        <button type="button" className="touch" title="Select several layers, one tap each" aria-pressed={multi} onClick={() => setMulti(!multi)}><Icon name="multi" />Multi</button>
        <span className="grow" />
        <button type="button" className="touch" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.2, z / 1.4))}>−</button>
        <button type="button" className="touch" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => Math.min(12, z * 1.4))}>+</button>
        <button type="button" aria-pressed={path} title="Show the path of keyframed positions" onClick={() => setPath(!path)}>Paths</button>
        <button type="button" aria-pressed={safe} title="Show the area that no player covers" onClick={() => setSafe(!safe)}>Safe area</button>
        <button type="button" title="Fit to the window. Ctrl+wheel zooms." onClick={() => setZoom(1)}>{Math.round(k * 100)}%</button>
      </div>
    </div>
  )
}

type Drag = { mode: 'move' | 'scale' | 'rotate' | 'pan' | 'frame' | 'framezoom' | 'point' | 'stretch'; point?: number; x: number; y: number; orig: Layer[]; cam: Camera; view: View; cx: number; cy: number; moved: boolean }

function Overlay({ zoomed, k, W, H, safe, wide, path }: { zoomed: boolean; k: number; W: number; H: number; safe: boolean; wide: View | null; path: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [guide, setGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false })
  const time = usePlayer((s) => s.time), playing = usePlayer((s) => s.playing)
  const selected = useStore((s) => s.selected), p = useStore((s) => s.project)
  const [, redraw] = useState(0), { tool } = useUi(), chosen = selected.length === 1 ? p.layers.find((l) => l.id === selected[0]) : undefined
  // Letters and points belong to one layer, so another selection ends the tool.
  useEffect(() => { const u = getTool(); if (u === 'letters' || u === 'points') setTool('') }, [selected[0], selected.length])
  const parts = chosen && live(chosen, time) && !playing && ((tool === 'letters' && chosen.type === 'text') || (tool === 'points' && chosen.type === 'shape' && chosen.shape === 'path')) ? chosen : null
  useEffect(() => onMedia(() => redraw((n) => n + 1)), [])
  const viewNow = () => wide ?? viewAt(project().camera, now())
  const view = wide ?? viewAt(p.camera, time)

  const at = (e: { clientX: number; clientY: number }) => { const r = svg.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } }
  const hits = (x: number, y: number) => drawOrder(project(), now()).filter((l) => {
    const q = live(l, now()) && !l.locked ? poseOf(project(), l, now(), viewNow()) : null
    if (!q) return false
    const box = layerBox(l, now() - l.start), a = -q.r * DEG, dx = x - q.x, dy = y - q.y, pad = l.type === 'shape' && l.shape === 'line' ? 12 : 0
    const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / (q.s || 1), ly = (dx * Math.sin(a) + dy * Math.cos(a)) / (q.s || 1)
    return lx >= box.x - pad && lx <= box.x + box.w + pad && ly >= box.y - pad && ly <= box.y + box.h + pad
  })
  const hit = (x: number, y: number) => hits(x, y).at(-1)
  const menu = (e: React.MouseEvent) => {
    const q = at(e), under = hits(q.x, q.y).reverse(), l = under.find((x) => get().selected.includes(x.id)) ?? under[0], v = viewNow()
    if (l) { pickLayer(l.id); openMenu(e, ...layerMenu(l, under)); return }
    if (get().selected[0] === CAMERA) { openMenu(e, ...cameraMenu()); return }
    const s = sceneAt(v, W, H, q)
    openMenu(e, ...stageMenu({ x: Math.round(s.x), y: Math.round(s.y) }, !!wide))
  }
  const begin = (e: PE, mode: Drag['mode'], center?: { x: number; y: number }, point?: number) => {
    if (e.button) return
    e.stopPropagation()
    svg.current!.setPointerCapture(e.pointerId)
    const q = at(e)
    drag.current = { mode, point, ...q, orig: project().layers.filter((l) => get().selected.includes(l.id)), cam: project().camera, view: viewNow(), cx: center?.x ?? 0, cy: center?.y ?? 0, moved: false }
  }
  const down = (e: PE) => {
    if (e.button) return
    if (get().selected[0] === CAMERA && !wide) { if (!isPlaying()) begin(e, 'pan'); return }
    const q = at(e), l = hit(q.x, q.y)
    if (!l) { if (!e.shiftKey && !isMulti()) select([]); return }
    const cur = get().selected.filter((i) => i !== CAMERA)
    if (e.shiftKey || isMulti()) select(cur.includes(l.id) ? cur.filter((i) => i !== l.id) : [...cur, l.id])
    else if (!cur.includes(l.id)) select([l.id])
    if (!isPlaying()) begin(e, 'move')
  }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    const q = at(e), t = now(), sx = q.x - d.x, sy = q.y - d.y
    if (!d.moved && Math.hypot(sx, sy) * k < 3) return
    d.moved = true
    /** Screen distance turned into scene distance. */
    const toScene = (v: View, cam: number) => { const a = v.rotation * DEG; return { dx: (sx * Math.cos(a) - sy * Math.sin(a)) / cam, dy: (sx * Math.sin(a) + sy * Math.cos(a)) / cam } }
    const moveCam = (dx: number, dy: number) => setCam(() => withProp(withProp(d.cam, 'x', t, Math.round(propAt(d.cam, 'x', t) + dx)), 'y', t, Math.round(propAt(d.cam, 'y', t) + dy)), 'camdrag')
    if (d.mode === 'pan') { const { dx, dy } = toScene(d.view, d.view.zoom); moveCam(-dx, -dy); return }
    if (d.mode === 'frame') { const { dx, dy } = toScene(d.view, d.view.zoom * shrink(propAt(d.cam, 'z', t))); moveCam(dx, dy); return }
    if (d.mode === 'framezoom') {
      const f = Math.hypot(q.x - d.cx, q.y - d.cy) / Math.max(1, Math.hypot(d.x - d.cx, d.y - d.cy))
      setCam(() => withProp(d.cam, 'zoom', t, Number(Math.min(50, propAt(d.cam, 'zoom', t) / Math.max(0.02, f)).toFixed(4))), 'camdrag')
      return
    }
    if (d.mode === 'point') {
      const l = d.orig[0], pose = l && poseOf(project(), l, t, d.view)
      if (!pose || l.type !== 'text' || !l.path) return
      const a = -pose.r * DEG, points = l.path.points.map((pt, i) => (i !== d.point ? pt : [Math.round(pt[0] + (sx * Math.cos(a) - sy * Math.sin(a)) / (pose.s * (propAt(l, 'sx', t - l.start) || 1))), Math.round(pt[1] + (sx * Math.sin(a) + sy * Math.cos(a)) / (pose.s * (propAt(l, 'sy', t - l.start) || 1)))])) as TextPath['points']
      updateLayers([l.id], (x) => (x.type === 'text' ? { ...x, path: { ...l.path!, points } } : x), 'stage')
      return
    }
    if (d.mode === 'stretch') {
      // The share by which the dragged edge moved away from the origin of the layer, along its own axis.
      const l = d.orig[0], pose = l && poseOf(project(), l, t, d.view), side = d.point!, prop = side < 2 ? 'sx' : 'sy'
      if (!pose) return
      const a = -pose.r * DEG, along = (x: number, y: number) => (side < 2 ? x * Math.cos(a) - y * Math.sin(a) : x * Math.sin(a) + y * Math.cos(a))
      const f = along(q.x - d.cx, q.y - d.cy) / (along(d.x - d.cx, d.y - d.cy) || 1)
      updateLayers(d.orig.map((o) => o.id), (x) => { const o = d.orig.find((y) => y.id === x.id)!, lt = t - o.start; return withProp(o, prop, lt, Number(Math.min(20, Math.max(0.02, propAt(o, prop, lt) * f)).toFixed(3))) }, 'stage')
      return
    }
    const from = (id: string) => d.orig.find((l) => l.id === id)!, ids = d.orig.map((l) => l.id)
    if (d.mode === 'move') {
      const first = d.orig[0]
      if (!first) return
      const x0 = propAt(first, 'x', t - first.start), y0 = propAt(first, 'y', t - first.start), near = 7 / k
      const shift = (l: Layer) => {
        if (l.pinned) return { dx: sx, dy: sy }
        return toScene(d.view, (d.view.zoom * FOCAL) / Math.max(40, FOCAL + propAt(l, 'z', t - l.start) - d.view.z))
      }
      const main = shift(first), lock = e.shiftKey ? (Math.abs(main.dx) > Math.abs(main.dy) ? 'y' : 'x') : ''
      const onX = !e.altKey && lock !== 'x' && Math.abs(x0 + main.dx) < near, onY = !e.altKey && lock !== 'y' && Math.abs(y0 + main.dy) < near
      setGuide({ x: onX && !wide, y: onY && !wide })
      updateLayers(ids, (l) => {
        const o = from(l.id), lt = t - o.start, s = shift(o)
        const dx = lock === 'x' ? 0 : onX ? -x0 : s.dx, dy = lock === 'y' ? 0 : onY ? -y0 : s.dy
        return withProp(withProp(o, 'x', lt, Math.round(propAt(o, 'x', lt) + dx)), 'y', lt, Math.round(propAt(o, 'y', lt) + dy))
      }, 'stage')
    } else if (d.mode === 'scale') {
      const f = Math.hypot(q.x - d.cx, q.y - d.cy) / Math.max(1, Math.hypot(d.x - d.cx, d.y - d.cy))
      updateLayers(ids, (l) => { const o = from(l.id), lt = t - o.start; return withProp(o, 'scale', lt, Math.max(0.01, Number((propAt(o, 'scale', lt) * f).toFixed(3)))) }, 'stage')
    } else {
      const turn = (Math.atan2(q.y - d.cy, q.x - d.cx) - Math.atan2(d.y - d.cy, d.x - d.cx)) / DEG
      updateLayers(ids, (l) => {
        const o = from(l.id), lt = t - o.start
        let r = propAt(o, 'rotation', lt) + (turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn)
        r = e.shiftKey ? Math.round(r / 15) * 15 : Math.round(r * 10) / 10
        return withProp(o, 'rotation', lt, r)
      }, 'stage')
    }
  }
  const up = () => { drag.current = null; setGuide({ x: false, y: false }); endGesture() }

  const h = (coarse ? 15 : 9) / k, camOn = selected[0] === CAMERA
  // Guides mark the scene's origin, which the camera may have moved away from.
  const origin = { x: W / 2 - view.x * view.zoom, y: H / 2 - view.y * view.zoom }
  const own = viewAt(p.camera, time)
  // The frame lies in the plane that the camera shows at its real size.
  const spotOf = (v: { x: number; y: number; z: number }) => { const f = wide!.zoom * shrink(v.z); return { x: W / 2 + (v.x - wide!.x) * f, y: H / 2 + (v.y - wide!.y) * f, f } }
  const frame = wide && { ...spotOf(own), s: spotOf(own).f / own.zoom }
  const toFrame = (t: number) => { const s = spotOf({ x: propAt(p.camera, 'x', t), y: propAt(p.camera, 'y', t), z: propAt(p.camera, 'z', t) }); return `${s.x},${s.y}` }
  const trail = wide && path && (p.camera.tracks.x || p.camera.tracks.y) ? Array.from({ length: 241 }, (_, i) => toFrame((i / 240) * p.duration)).join(' ') : ''
  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={menu}
      onDoubleClick={(e) => { const q = at(e); const l = camOn ? undefined : hit(q.x, q.y); if (l?.type === 'text') focusText(); else if (l?.type === 'shape' && l.shape === 'path') editParts() }}>
      {/* Catches clicks around the frame. Not when zoomed in, where it would stretch the scroll area. */}
      {zoomed ? <rect width={W} height={H} fill="transparent" /> : <rect x={-9999} y={-9999} width={W + 19998} height={H + 19998} fill="transparent" />}
      {safe && !wide && <g className="safe"><rect x={W * 0.05} y={H * 0.05} width={W * 0.9} height={H * 0.9} /><rect x={W * 0.1} y={H * 0.1} width={W * 0.8} height={H * 0.8} /></g>}
      {guide.x && <line className="guide" x1={origin.x} x2={origin.x} y1={0} y2={H} />}
      {guide.y && <line className="guide" y1={origin.y} y2={origin.y} x1={0} x2={W} />}
      {trail && <polyline className="trail camtrail" points={trail} />}
      {!playing && !parts && tool !== 'pen' && tool !== 'draw' && p.layers.filter((l) => selected.includes(l.id) && live(l, time)).map((l) => {
        const q = poseOf(p, l, time, view)
        if (!q) return null
        const box = layerBox(l, time - l.start), b = { x: box.x * q.s, y: box.y * q.s, w: box.w * q.s, h: box.h * q.s }, len = l.end - l.start
        const curve = l.type === 'text' ? curveAt(l, time - l.start) : null, slide = curve ? propAt(l, 'along', time - l.start) : 0
        const pts = l.type === 'text' && l.path?.kind === 'free' && l.id === selected[0] ? l.path.points.map((c) => [c[0] * q.s * propAt(l, 'sx', time - l.start), c[1] * q.s * propAt(l, 'sy', time - l.start)]) : null
        const ex = q.s * propAt(l, 'sx', time - l.start), ey = q.s * propAt(l, 'sy', time - l.start)
        const spot = (t: number) => poseOf(p, l, l.start + t, view)
        const keys = [...(l.tracks.x ?? []), ...(l.tracks.y ?? [])]
        return (
          <g key={l.id} className="sel">
            {path && keys.length > 1 && <>
              <polyline className="trail" points={Array.from({ length: 121 }, (_, i) => spot((i / 120) * len)).flatMap((s) => (s ? [`${s.x},${s.y}`] : [])).join(' ')} />
              {keys.map((key, i) => { const s = spot(key.t); return s && <circle key={i} className="tdot" cx={s.x} cy={s.y} r={3.5 / k} /> })}
            </>}
            <g transform={`translate(${q.x} ${q.y}) rotate(${q.r}) skewX(${-propAt(l, 'skew', time - l.start)})`}>
              <rect className="edge" x={b.x} y={b.y} width={Math.max(0, b.w)} height={Math.max(0, b.h)} />
              {!l.locked && <>
                {curve && <polyline className="trail" points={Array.from({ length: 97 }, (_, i) => curve.at(curve.from - slide + (i / 96) * (curve.to - curve.from))).map((s) => `${s.x * ex},${s.y * ey}`).join(' ')} />}
                <line className="edge" x1={b.x + b.w / 2} x2={b.x + b.w / 2} y1={b.y} y2={b.y - 24 / k} />
                <circle className="grip" cx={b.x + b.w / 2} cy={b.y - 24 / k} r={h * 0.6} style={{ cursor: 'grab' }} onPointerDown={(e) => begin(e, 'rotate', q)} />
                {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => (
                  <rect key={`${i}${j}`} className="grip" x={b.x + b.w * i - h / 2} y={b.y + b.h * j - h / 2} width={h} height={h} style={{ cursor: i === j ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(e) => begin(e, 'scale', q)} />
                ))}
                {([[b.x, b.y + b.h / 2, 'ew-resize'], [b.x + b.w, b.y + b.h / 2, 'ew-resize'], [b.x + b.w / 2, b.y, ''], [b.x + b.w / 2, b.y + b.h, 'ns-resize']] as const).map(([x, y, cursor], i) => (
                  // No handle on the edge that holds the layer in place, and none where the turning handle is.
                  cursor && Math.abs(i < 2 ? x : y) > h && <rect key={i} className="grip side" x={x - (i < 2 ? h / 3 : h)} y={y - (i < 2 ? h : h / 3)} width={i < 2 ? h / 1.5 : h * 2} height={i < 2 ? h * 2 : h / 1.5} style={{ cursor }} onPointerDown={(e) => begin(e, 'stretch', q, i)}><title>Drag to stretch or squash</title></rect>
                ))}
                {pts && <>
                  <polyline className="trail" points={`${pts[0]} ${pts[1]}`} /><polyline className="trail" points={`${pts[2]} ${pts[3]}`} />
                  {pts.map((c, i) => <circle key={i} className="grip pt" cx={c[0]} cy={c[1]} r={h * 0.7} onPointerDown={(e) => begin(e, 'point', undefined, i)} />)}
                </>}
              </>}
            </g>
          </g>
        )
      })}
      {frame && (
        <g className={`camframe${camOn ? ' on' : ''}`} transform={`translate(${frame.x} ${frame.y}) rotate(${own.rotation})`}>
          <rect className="body" x={(-W / 2) * frame.s} y={(-H / 2) * frame.s} width={W * frame.s} height={H * frame.s} style={{ pointerEvents: camOn ? 'all' : 'stroke' }} onPointerDown={(e) => { if (!camOn) select([CAMERA]); begin(e, 'frame') }} />
          <text x={(-W / 2) * frame.s} y={(-H / 2) * frame.s - 6 / k} fontSize={12 / k}>Camera</text>
          {camOn && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => <rect key={`${i}${j}`} className="grip" x={(i * W * frame.s) / 2 - h / 2} y={(j * H * frame.s) / 2 - h / 2} width={h} height={h} style={{ cursor: i === j ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={(e) => begin(e, 'framezoom', frame)} />)}
        </g>
      )}
      {parts?.type === 'text' && <g className="sel"><LetterTool p={p} l={parts} time={time} view={view} k={k} grip={coarse ? 15 : 9} /></g>}
      {parts?.type === 'shape' && <g className="sel"><PointTool key={parts.id} p={p} l={parts} time={time} view={view} k={k} grip={coarse ? 15 : 9} /></g>}
      {(tool === 'pen' || tool === 'draw') && <g className="sel"><PenTool key={tool} mode={tool} W={W} H={H} view={view} k={k} /></g>}
    </svg>
  )
}
