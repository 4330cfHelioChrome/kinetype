import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as PE } from 'react'
import { openMenu } from './ContextMenu'
import { Icon } from './icons'
import { audioMenu, cameraMenu, keyMenu, laneMenu, layerMenu, markerMenu, partMenu, pickLayer, timeMenu, trackMenu } from './menus'
import { isMulti, openBeat, propName, say, toggleBeatSnap } from '../actions'
import { peaks } from '../engine/beats'
import { changeKeys, type KeyRef } from '../engine/keyframes'
import { livePaths } from '../engine/paths'
import { firstBars, hitsIn, nearest, stepsIn } from '../engine/tempo'
import { ANIM_PROPS, CAM_PROPS, type Keyframe, type Layer, type Tempo, type VideoLayer } from '../engine/types'
import { cutLeft, cutRight, sourceAt } from '../engine/clip'
import { maskRows } from '../engine/render'
import { audioMono, onMedia } from '../media'
import { onStrips, PEAKS, stripOf } from '../video'
import { now, seek, setClicking, setLooping, setRange, setSpeed, step, subscribe as onPlayer, toggle, usePlayer } from '../player'
import { animated, CAMERA, endGesture, get, PROJECT, project, reorder, rowsOf, select, selectKeys, update, updateAnimated, updateLayers, useStore } from '../store'

/** The same condition as in styles.css, where the names column gets narrower. */
const SMALL = matchMedia('(max-width: 860px), (max-height: 480px)')
const onSmall = (f: () => void) => { SMALL.addEventListener('change', f); return () => SMALL.removeEventListener('change', f) }
export const clockText = (t: number, fps: number) => {
  const f = Math.round(t * fps), s = Math.floor(f / fps)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(Math.round(f % fps)).padStart(2, '0')}`
}

/** Moves a time to the nearest marker, edge or the playhead when one is close; otherwise to the frame grid. */
function snap(t: number, near: number, skip: string[], off: boolean): number {
  const p = project()
  if (!off) {
    // With a beat, anything else has to be nearer than the next beat to win.
    const beat = p.tempo?.snap ? nearest(hitsIn(p.tempo, p.duration), t) : null
    let best = beat === null ? near : Math.min(near, Math.abs(beat - t)), to: number | null = null
    for (const c of [0, p.duration, now(), ...p.markers, ...p.layers.filter((l) => !skip.includes(l.id)).flatMap((l) => [l.start, l.end])]) if (Math.abs(c - t) < best) { best = Math.abs(c - t); to = c }
    if (to !== null) return to
  }
  if (!off && p.tempo?.snap) { const b = nearest(hitsIn(p.tempo, p.duration), t); if (b !== null) return b }
  return Math.round(t * p.fps) / p.fps
}

export function Timeline() {
  const HEAD = useSyncExternalStore(onSmall, () => SMALL.matches) ? 122 : 190
  const p = useStore((s) => s.project), selected = useStore((s) => s.selected), key = useStore((s) => s.key), picked = useStore((s) => s.keys)
  const playing = usePlayer((s) => s.playing), looping = usePlayer((s) => s.looping), speed = usePlayer((s) => s.speed), range = usePlayer((s) => s.range), clicking = usePlayer((s) => s.clicking)
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), clock = useRef<HTMLElement>(null)
  const [room, setRoom] = useState(800)
  const [zoom, setZoom] = useState(1)
  const pps = Math.max(2, (room / p.duration) * zoom), width = p.duration * pps

  useEffect(() => {
    const ro = new ResizeObserver(() => setRoom(Math.max(100, box.current!.clientWidth - HEAD - 24)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [HEAD])
  const view = useRef({ zoom, pps, HEAD }), hold = useRef<{ t: number; x: number } | null>(null)
  useLayoutEffect(() => {
    view.current = { zoom, pps, HEAD }
    if (hold.current) box.current!.scrollLeft = hold.current.t * pps - hold.current.x
    hold.current = null
  }, [zoom, pps, HEAD])
  useLayoutEffect(() => {
    const place = () => {
      const x = now() * pps, el = box.current!
      head.current!.style.transform = `translateX(${HEAD + x}px)`
      clock.current!.textContent = clockText(now(), project().fps)
      if (playing && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - HEAD - 30)) el.scrollLeft = Math.max(0, x - 40)
    }
    place()
    return onPlayer(place)
  }, [pps, playing, p.fps, HEAD])

  // The wheel zooms around the pointer. Over the names, with Alt or sideways it scrolls.
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      const v = view.current, pinch = e.ctrlKey || e.metaKey, x = e.clientX - el.getBoundingClientRect().left - v.HEAD, dy = e.deltaY * (e.deltaMode ? 33 : 1)
      if (!pinch && (x < 0 || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) return
      e.preventDefault()
      if (e.altKey) { el.scrollTop += dy; return }
      // A pinch on a touchpad arrives as Ctrl+wheel with small steps.
      const next = Math.min(60, Math.max(1, v.zoom * Math.exp(-dy * (pinch && Math.abs(dy) < 50 ? 0.01 : 0.002))))
      if (next === v.zoom) return
      hold.current ??= { t: (Math.max(0, x) + el.scrollLeft) / v.pps, x: Math.max(0, x) }
      v.zoom = next
      setZoom(next)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const timeAt = (e: { clientX: number }) => (e.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft - HEAD) / pps
  /** Time under the pointer for a menu, on the beat or the frame grid. */
  const spot = (e: { clientX: number; altKey: boolean }) => Math.min(p.duration, Math.max(0, snap(Math.max(0, timeAt(e)), 7 / pps, [], e.altKey)))
  const scrub = (e: PE) => { if (e.buttons & 1) { 
    e.currentTarget.setPointerCapture(e.pointerId)
    const t = timeAt(e), q = project(), b = q.tempo?.snap && !e.altKey ? nearest(hitsIn(q.tempo, q.duration), t) : null
    if (b !== null && Math.abs(b - t) < 7 / pps) seek(b, true)
    else seek(t)
  } }

  const gesture = (e: PE, onMove: (dt: number, ev: PointerEvent) => void, onClick = () => {}) => {
    const x0 = e.clientX, s0 = box.current!.scrollLeft
    let on = false
    const move = (ev: PointerEvent) => { if (!on && Math.abs(ev.clientX - x0) < 3) return; on = true; onMove((ev.clientX - x0 + box.current!.scrollLeft - s0) / pps, ev) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); endGesture(); if (!on) onClick() }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }
  const barDown = (e: PE, l: Layer, part: 'move' | 'l' | 'r') => {
    if (e.button) return
    e.stopPropagation()
    const cur = get().selected.filter((i) => i !== CAMERA)
    if (e.shiftKey || e.ctrlKey || e.metaKey || isMulti()) select(cur.includes(l.id) ? cur.filter((i) => i !== l.id) : [...cur, l.id])
    else if (!cur.includes(l.id) || key) select(cur.includes(l.id) ? cur : [l.id])
    if (l.locked) return
    const ids = part === 'move' ? get().selected : [l.id], orig = new Map(project().layers.map((x) => [x.id, x])), near = 7 / pps
    gesture(e, (dt, ev) => {
      if (part === 'move') {
        const first = Math.min(...ids.map((i) => orig.get(i)!.start)), len = l.end - l.start
        const a = snap(l.start + dt, near, ids, ev.altKey), b = snap(l.end + dt, near, ids, ev.altKey) - len
        const d = Math.max(-first, (Math.abs(a - l.start - dt) <= Math.abs(b - l.start - dt) ? a : b) - l.start), beat = !ev.altKey && project().tempo?.snap ? Math.max(-first, a - l.start) : d
        updateLayers(ids, (x) => ({ ...x, start: orig.get(x.id)!.start + beat, end: orig.get(x.id)!.end + beat }), 'bar')
      } else if (part === 'l') {
        const next = cutLeft(l, snap(l.start + dt, near, ids, ev.altKey))
        updateLayers(ids, () => next, 'bar')
      } else { const next = cutRight(l, snap(l.end + dt, near, ids, ev.altKey)); updateLayers(ids, () => next, 'bar') }
    })
  }
  /** Pulls a frame over the keyframes of the open layer and selects those inside. */
  const boxKeys = (e: PE, id: string, start: number) => {
    if (e.button) return
    e.stopPropagation()
    const add = e.shiftKey || e.ctrlKey || e.metaKey || isMulti(), before = add && get().key?.layer === id ? get().keys : []
    if (!before.length) select([id])
    const host = e.currentTarget.closest('.tin') as HTMLElement, o = host.getBoundingClientRect(), x0 = e.clientX - o.left, y0 = e.clientY - o.top, el = document.createElement('div')
    el.className = 'marquee'
    host.append(el)
    addEventListener('pointerup', () => el.remove(), { once: true })
    addEventListener('pointercancel', () => el.remove(), { once: true })
    gesture(e, (_dt, ev) => {
      const r = host.getBoundingClientRect(), x1 = ev.clientX - r.left, y1 = ev.clientY - r.top, [l, w, t, h] = [Math.min(x0, x1), Math.abs(x1 - x0), Math.min(y0, y1), Math.abs(y1 - y0)]
      Object.assign(el.style, { left: `${l}px`, width: `${w}px`, top: `${t}px`, height: `${h}px` })
      const a = (l - HEAD) / pps - start, b = (l + w - HEAD) / pps - start, refs: KeyRef[] = [...before]
      for (const row of host.querySelectorAll<HTMLElement>('.krow')) {
        const q = row.getBoundingClientRect(), prop = row.dataset.prop!
        if (q.bottom - r.top < t || q.top - r.top > t + h) continue
        for (const k of animated(id)?.tracks[prop] ?? []) if (k.t >= a && k.t <= b && !refs.some((x) => x.prop === prop && x.t === k.t)) refs.push({ prop, t: k.t })
      }
      selectKeys(id, refs)
    })
  }
  const keyDown = (e: PE, id: string, prop: string, t: number, start: number, length: number, locked: boolean) => {
    if (e.button) return
    e.stopPropagation()
    const own = get().key?.layer === id ? get().keys : [], isOwn = (r: KeyRef) => r.prop === prop && r.t === t
    if (e.ctrlKey || e.metaKey || isMulti()) {
      if (own.some(isOwn)) { selectKeys(id, own.filter((r) => !isOwn(r))); return }
      selectKeys(id, [...own, { prop, t }])
    } else selectKeys(id, own.some(isOwn) ? [...own.filter((r) => !isOwn(r)), { prop, t }] : [{ prop, t }])
    if (locked) return
    const orig = animated(id)!, set = get().keys
    // Shift moves this keyframe and all that follow, which keeps the rhythm of a finished move.
    const moving = e.shiftKey ? [...set, ...(orig.tracks[prop] ?? []).filter((q) => q.t > t && !set.some((r) => r.prop === prop && r.t === q.t)).map((q) => ({ prop, t: q.t }))] : set
    const lo = -Math.min(...moving.map((r) => r.t))
    gesture(e, (dt, ev) => {
      const nt = Math.max(0, Math.min(length, snap(start + t + dt, 7 / pps, [], ev.altKey) - start)), d = Math.max(lo, nt - t)
      const next = changeKeys(orig, moving, length, (q) => ({ ...q, t: q.t + d }))
      if (!next) return
      updateAnimated(id, (x) => ({ ...x, tracks: next.tracks }), 'key')
      selectKeys(id, set.map((r) => ({ ...r, t: r.t + d })))
    }, () => { if (!e.ctrlKey && !e.metaKey && !isMulti()) selectKeys(id, [{ prop, t }]) })
  }
  const keyRow = (id: string, prop: string, keys: Keyframe[], start: number, length: number, locked: boolean) => (
    <div className="trow krow" data-prop={prop} key={id + prop}>
      <div className="thead">{propName(prop)}</div>
      <div className="lane" onPointerDown={(e) => boxKeys(e, id, start)} onContextMenu={(e) => openMenu(e, ...trackMenu(id, prop, spot(e), start, length, locked))}>
        {keys.map((q) => <button type="button" key={q.t} aria-label={`${propName(prop)} keyframe at ${(start + q.t).toFixed(2)} s`} title="Drag to move. Shift+drag moves all that follow. Ctrl+click selects several." className={`key${key?.layer === id && picked.some((r) => r.prop === prop && r.t === q.t) ? ' on' : ''}`} style={{ left: (start + q.t) * pps }}
          onPointerDown={(e) => keyDown(e, id, prop, q.t, start, length, locked)} onDoubleClick={() => seek(start + q.t)} onContextMenu={(e) => openMenu(e, ...keyMenu(id, prop, q.t, start, locked))} />)}
      </div>
    </div>
  )

  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120], tick = steps.find((s) => s * pps > 56) ?? 300
  const windows = maskRows(p), rows = rowsOf(p).reverse(), camOn = selected[0] === CAMERA, canvasOn = selected[0] === PROJECT, canvasKeys = livePaths(p)
  return (
    <section className="pane timeline" aria-label="Timeline">
      <div className="ptabs"><span className="ptab on">Timeline</span>
        <div className="transport">
          <button type="button" title="To the start (Home)" aria-label="To the start" onClick={() => seek(0)}><Icon name="start" /></button>
          <button type="button" title="Back one frame (Left)" aria-label="Back one frame" onClick={() => step(-1)}><Icon name="back" /></button>
          <button type="button" className="play" title={`${playing ? 'Pause' : 'Play'} (Space)`} aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} /></button>
          <button type="button" title="Forward one frame (Right)" aria-label="Forward one frame" onClick={() => step(1)}><Icon name="forward" /></button>
          <button type="button" aria-pressed={looping} title="Repeat" aria-label="Repeat" onClick={() => setLooping(!looping)}><Icon name="repeat" /></button>
          <button type="button" aria-pressed={!!range} aria-label={range ? 'Clear the range' : 'Repeat a range'} title={range ? 'Play the whole project again' : 'Repeat only a part: set its start (I) and end (O) at the playhead'} onClick={() => (range ? setRange(null) : say('Move the playhead and press I for the start and O for the end of the part to repeat.'))}><Icon name="range" /></button>
          <button type="button" aria-pressed={!!p.tempo?.snap} aria-label="Snap to the beat" title={p.tempo ? 'Snap to the beat (hold Alt to move freely)' : 'Set the beat (B)'} onClick={toggleBeatSnap}><Icon name="magnet" /></button>
          <button type="button" aria-pressed={!!p.tempo && clicking} aria-label="Metronome" title="Metronome: a click on every beat while playing. It is not exported." onClick={() => { if (!p.tempo) openBeat(); setClicking(!clicking || !p.tempo) }}><Icon name="beat" /></button>
          <select aria-label="Playback speed" title="Playback speed. Exports are not affected." value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{[0.1, 0.25, 0.5, 1, 2].map((v) => <option key={v} value={v}>{v}×</option>)}</select>
          <b className="clock" ref={clock} />
          <span className="dim">/ {clockText(p.duration, p.fps)}</span>
        </div>
        <span className="grow" />
        <button type="button" className="mini" title="Move the selected layers up (Ctrl+])" aria-label="Move up" disabled={!selected.length} onClick={() => reorder(1)}><Icon name="up" /></button>
        <button type="button" className="mini" title="Move the selected layers down (Ctrl+[)" aria-label="Move down" disabled={!selected.length} onClick={() => reorder(-1)}><Icon name="down" /></button>
        <label className="zoom">Zoom<input type="range" min={0} max={1} step={0.01} value={Math.log(zoom) / Math.log(60)} onChange={(e) => setZoom(60 ** Number(e.target.value))} /></label>
      </div>
      <div className="tbox" ref={box} onContextMenu={(e) => openMenu(e, ...laneMenu(spot(e)))}>
        <div className="tin" style={{ width: HEAD + width + 24, '--head': `${HEAD}px` } as CSSProperties}>
          <div className="ruler" onPointerDown={scrub} onPointerMove={scrub} onContextMenu={(e) => openMenu(e, ...timeMenu(spot(e), !!range))}>
            <span className="thead" />
            <div className="ticks">
              {p.tempo && <BarNumbers tempo={p.tempo} duration={p.duration} pps={pps} />}
              {range && <s style={{ left: range.a * pps, width: (range.b - range.a) * pps }} />}
              {!p.tempo && Array.from({ length: Math.floor(p.duration / tick) + 1 }, (_, i) => <i key={i} style={{ left: i * tick * pps }}>{Number((i * tick).toFixed(2))}s</i>)}
              {p.markers.map((m) => <b key={m} style={{ left: m * pps }} title="Marker. Double-click to remove." onDoubleClick={() => update((q) => ({ ...q, markers: q.markers.filter((x) => x !== m) }))} onContextMenu={(e) => openMenu(e, ...markerMenu(m))} />)}
            </div>
          </div>
          {p.tempo && <BeatLines tempo={p.tempo} duration={p.duration} pps={pps} left={HEAD} />}
          <div className={`trow camrow${camOn ? ' sel' : ''}`} onContextMenu={(e) => { select([CAMERA]); openMenu(e, ...cameraMenu()) }}>
            <div className="thead"><button type="button" className="nm" title="Select the camera (C)" onClick={() => select([CAMERA])}><i>⌖</i>Camera</button></div>
            <div className="lane" onPointerDown={(e) => { if (!e.button) select([CAMERA]) }}>
              {!camOn && [...new Set(CAM_PROPS.flatMap((n) => (p.camera.tracks[n] ?? []).map((q) => q.t)))].map((t) => <span key={t} className="key mini-key" style={{ left: t * pps }} />)}
              {camOn && !Object.keys(p.camera.tracks).length && <em>No keyframes yet. Use Quick moves or ◆ on the right.</em>}
            </div>
          </div>
          {camOn && CAM_PROPS.filter((n) => p.camera.tracks[n]?.length).map((n) => keyRow(CAMERA, n, p.camera.tracks[n]!, 0, p.duration, false))}
          {canvasKeys.length > 0 && <>
            <div className={`trow camrow${canvasOn ? ' sel' : ''}`}>
              <div className="thead"><button type="button" className="nm" title="Keyframes of the background and the finish" onClick={() => select([PROJECT])}><i>▭</i>Canvas</button></div>
              <div className="lane" onPointerDown={(e) => { if (!e.button) select([PROJECT]) }}>{!canvasOn && [...new Set(canvasKeys.flatMap((n) => p.tracks[n]!.map((q) => q.t)))].map((t) => <span key={t} className="key mini-key" style={{ left: t * pps }} />)}</div>
            </div>
            {canvasOn && canvasKeys.map((n) => keyRow(PROJECT, n, p.tracks[n]!, 0, p.duration, false))}
          </>}
          {!rows.length && <div className="tempty"><em>No layers yet. Add text from the toolbar, or click a preset.</em></div>}
          {rows.map((row) => {
            const ls = p.layers.filter((l) => l.row === row), one = ls.find((l) => selected.includes(l.id)), first = one ?? ls[0], ids = ls.map((l) => l.id)
            const open = selected.length === 1 && one ? [...ANIM_PROPS.filter((n) => one.tracks[n]?.length), ...livePaths(one)] : []
            const flag = (o: Partial<Layer>) => update((q) => ({ ...q, layers: q.layers.map((l) => (l.row === row ? ({ ...l, ...o } as Layer) : l)) }))
            return (
              <div key={row}>
                <div className={`trow${one ? ' sel' : ''}`} onContextMenu={(e) => openMenu(e, ...laneMenu(spot(e), row))}>
                  <div className="thead" onContextMenu={(e) => { if (!ids.some((i) => get().selected.includes(i))) select(ids); openMenu(e, ...layerMenu(first)) }}>
                    <button type="button" className="nm" title={ls.length > 1 ? 'Select all layers in this row' : first.name} onClick={() => { const cur = get().selected.filter((i) => i !== CAMERA); select(!isMulti() ? ids : ids.every((i) => cur.includes(i)) ? cur.filter((i) => !ids.includes(i)) : [...new Set([...cur, ...ids])]); if (ls.length > 1) say(`${ls.length} layers selected. Edits apply to all of them.`) }}>
                      <i>{first.type === 'text' ? 'T' : first.type === 'image' ? '▣' : first.type === 'video' ? (first.soundOnly ? '♫' : '▶') : '◆'}</i>{windows.has(row) && <em title="Works as a mask for other layers and is not drawn itself">mask</em>}{first.name}{ls.length > 1 && <em>{ls.length}</em>}
                    </button>
                    <button type="button" className="eye" aria-label={first.locked ? 'Unlock' : 'Lock'} title={first.locked ? 'Unlock' : 'Lock'} aria-pressed={first.locked} onClick={() => flag({ locked: !first.locked })}><Icon name={first.locked ? 'lock' : 'open'} /></button>
                    <button type="button" className="eye" aria-label={first.visible ? 'Hide' : 'Show'} title={first.visible ? 'Hide' : 'Show'} aria-pressed={!first.visible} onClick={() => flag({ visible: !first.visible })}><Icon name={first.visible ? 'eye' : 'hidden'} /></button>
                  </div>
                  <div className="lane" onPointerDown={(e) => { if (!e.shiftKey && !e.button) select([]) }}>
                    {ls.map((l) => (
                      <div key={l.id} className={`bar ${l.type === 'video' && l.soundOnly ? 'sound' : l.type}${selected.includes(l.id) ? ' on' : ''}${l.visible ? '' : ' hid'}`} style={{ left: l.start * pps, width: Math.max(3, (l.end - l.start) * pps) }} onPointerDown={(e) => barDown(e, l, 'move')} onContextMenu={(e) => { pickLayer(l.id); openMenu(e, ...layerMenu(l)) }}>
                        <u className="l" onPointerDown={(e) => barDown(e, l, 'l')} />{l.type === 'video' && <ClipStrip l={l} width={(l.end - l.start) * pps} />}<span>{l.type === 'text' ? l.text.replace(/\n/g, ' ') : l.name}</span><u className="r" onPointerDown={(e) => barDown(e, l, 'r')} />
                      </div>
                    ))}
                  </div>
                </div>
                {one && open.map((n) => keyRow(one.id, n, one.tracks[n]!, one.start, one.end - one.start, one.locked))}
              </div>
            )
          })}
          {p.audio && <AudioRow pps={pps} width={width} />}
          <div className="playhead" ref={head} />
          <div className="names" aria-hidden="true"><div style={{ width: HEAD }} /></div>
        </div>
      </div>
    </section>
  )
}

/** Lines of the beat over all rows. Those that would stand too close are left out. */
const BeatLines = memo(function BeatLines({ tempo, duration, pps, left }: { tempo: Tempo; duration: number; pps: number; left: number }) {
  const d = ['', '', ''], last = [-99, -99, -99]
  for (const s of stepsIn(tempo, duration)) {
    if (!s.hit && s.level === 2) continue
    const x = Math.round(s.t * pps) + 0.5
    // A finer line needs room to the coarser ones as well.
    if (last.slice(0, s.level + 1).some((v) => x - v < (s.level === 0 ? 4 : 6))) continue
    last[s.level] = x
    d[s.level] += `M${x} 0V6000`
  }
  return <svg className="beats" style={{ left, width: duration * pps }} aria-hidden="true">{d.map((q, i) => <path key={i} d={q} className={`b${i}`} />)}</svg>
})
/** Bar numbers in the ruler, and a flag where a part of the beat starts. */
const BarNumbers = memo(function BarNumbers({ tempo, duration, pps }: { tempo: Tempo; duration: number; pps: number }) {
  const bars = firstBars(tempo.parts), at = tempo.parts.map((q) => q.at * pps), out: { x: number; bar: number }[] = [], all = stepsIn(tempo, duration).filter((s) => s.level === 0)
  const least = Math.min(...all.slice(1).map((s, i) => s.t - all[i].t).filter((v) => v > 0.05), duration) * pps, every = 2 ** Math.max(0, Math.ceil(Math.log2(34 / Math.max(0.01, least))))
  for (const s of all) { const x = s.t * pps; if ((s.bar - 1) % every === 0 && !at.some((a) => x > a - 26 && x < a + 104)) out.push({ x, bar: s.bar }) }
  return <>
    {out.map((o) => <i key={o.bar} style={{ left: o.x }}>{o.bar}</i>)}
    {tempo.parts.map((q, i) => <button type="button" key={i} className="flag" style={{ left: at[i] }} title={`From bar ${bars[i]}: ${q.bpm} BPM, ${q.beats}/${q.unit}. Click to change.`} onPointerDown={(e) => e.stopPropagation()} onClick={() => openBeat(i)} onContextMenu={(e) => openMenu(e, ...partMenu(i))}>{bars[i]} <b>{q.bpm} · {q.beats}/{q.unit}</b></button>)}
  </>
})

function AudioRow({ pps, width }: { pps: number; width: number }) {
  const a = useStore((s) => s.project.audio)!, name = useStore((s) => s.project.assets[a.asset]?.name)
  const ref = useRef<HTMLCanvasElement>(null), [v, setV] = useState(0)
  useEffect(() => onMedia(() => setV((n) => n + 1)), [])
  useEffect(() => {
    const m = audioMono(a.asset), c = ref.current!, w = Math.max(1, Math.min(6000, Math.round(width))), ctx = c.getContext('2d')!
    c.width = w
    c.height = 40
    if (!m) return
    // The decoder always delivers 48 kHz.
    const from = Math.floor((a.trim - a.start) * 48000), to = from + Math.floor((width / pps) * 48000)
    const s0 = Math.max(0, from), s1 = Math.min(m.length, to)
    if (s1 <= s0) return
    const x0 = ((s0 - from) / (to - from)) * w, n = Math.max(1, Math.round(((s1 - s0) / (to - from)) * w))
    ctx.fillStyle = '#7ab8a3'
    peaks(m.subarray(s0, s1), n).forEach((h, i) => { const y = Math.max(1, h * 38); ctx.fillRect(x0 + i, 20 - y / 2, 1, y) })
  }, [a, pps, width, v])
  return <div className="trow arow" onContextMenu={(e) => openMenu(e, ...audioMenu())}><button type="button" className="thead nm" onClick={() => select([])}><i>♪</i>{name}</button><canvas ref={ref} style={{ width }} /></div>
}

/** Small pictures of a video, or the waveform of a sound clip, in its bar. */
const ClipStrip = memo(function ClipStrip({ l, width }: { l: VideoLayer; width: number }) {
  const asset = useStore((s) => s.project.assets[l.asset]), ref = useRef<HTMLCanvasElement>(null), [v, setV] = useState(0)
  useEffect(() => { const again = () => setV((n) => n + 1), off = [onStrips(again), onMedia(again)]; return () => off.forEach((f) => f()) }, [])
  useEffect(() => {
    const c = ref.current!, w = Math.max(1, Math.min(8000, Math.round(width))), h = c.height = 28, x = c.getContext('2d')!, strip = asset && stripOf(asset), len = l.end - l.start
    c.width = w
    if (!strip) return
    const wave = (top: number, high: number, color: string) => {
      if (!strip.peaks || l.muted || !l.speed) return
      x.fillStyle = color
      for (let i = 0; i < w; i++) {
        const a = sourceAt(l, (i / w) * len) * PEAKS, b = sourceAt(l, ((i + 1) / w) * len) * PEAKS
        let peak = 0
        for (let k = Math.floor(Math.min(a, b)); k <= Math.max(a, b); k++) peak = Math.max(peak, strip.peaks[k] ?? 0)
        const y = Math.max(1, peak * high)
        x.fillRect(i, top + (high - y) / 2, 1, y)
      }
    }
    if (l.soundOnly) { wave(0, h, '#8fd0b8'); return }
    const tile = Math.max(8, h * strip.ratio)
    for (let at = 0; at < w; at += tile) {
      const img = strip.thumbs[Math.min(strip.thumbs.length - 1, Math.floor(sourceAt(l, (Math.min(w, at + tile / 2) / w) * len) / strip.step))]
      if (img) x.drawImage(img, at, 0, tile, h)
    }
    x.fillStyle = '#0b0d1066'
    x.fillRect(0, 0, w, h)
    wave(h * 0.55, h * 0.45, '#d8f3e8b0')
  }, [l, width, asset, v])
  return <canvas ref={ref} className="strip" aria-hidden="true" />
})
