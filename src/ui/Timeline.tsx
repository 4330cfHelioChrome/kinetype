import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent as PE } from 'react'
import { Icon } from './icons'
import { isMulti, PROP_NAMES, say } from '../actions'
import { peaks } from '../engine/beats'
import { ANIM_PROPS, CAM_PROPS, type Keyframe, type Layer } from '../engine/types'
import { audioMono, onMedia } from '../media'
import { now, seek, setLooping, setRange, setSpeed, step, subscribe as onPlayer, toggle, usePlayer } from '../player'
import { CAMERA, endGesture, get, keysOf, project, reorder, rowsOf, select, update, updateAnimated, updateLayers, useStore } from '../store'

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
    let best = near, to: number | null = null
    for (const c of [0, p.duration, now(), ...p.markers, ...p.layers.filter((l) => !skip.includes(l.id)).flatMap((l) => [l.start, l.end])]) if (Math.abs(c - t) < best) { best = Math.abs(c - t); to = c }
    if (to !== null) return to
  }
  return Math.round(t * p.fps) / p.fps
}

export function Timeline() {
  const HEAD = useSyncExternalStore(onSmall, () => SMALL.matches) ? 122 : 190
  const p = useStore((s) => s.project), selected = useStore((s) => s.selected), key = useStore((s) => s.key)
  const playing = usePlayer((s) => s.playing), looping = usePlayer((s) => s.looping), speed = usePlayer((s) => s.speed), range = usePlayer((s) => s.range)
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), clock = useRef<HTMLElement>(null)
  const [room, setRoom] = useState(800)
  const [zoom, setZoom] = useState(1)
  const pps = Math.max(2, (room / p.duration) * zoom), width = p.duration * pps

  useEffect(() => {
    const ro = new ResizeObserver(() => setRoom(Math.max(100, box.current!.clientWidth - HEAD - 24)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [HEAD])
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

  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setZoom((z) => Math.min(60, Math.max(1, z * Math.exp(-e.deltaY * 0.002))))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const timeAt = (e: { clientX: number }) => (e.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft - HEAD) / pps
  const scrub = (e: PE) => { if (e.buttons & 1) { e.currentTarget.setPointerCapture(e.pointerId); seek(timeAt(e)) } }

  const gesture = (e: PE, onMove: (dt: number, ev: PointerEvent) => void) => {
    const x0 = e.clientX, s0 = box.current!.scrollLeft
    let on = false
    const move = (ev: PointerEvent) => { if (!on && Math.abs(ev.clientX - x0) < 3) return; on = true; onMove((ev.clientX - x0 + box.current!.scrollLeft - s0) / pps, ev) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); endGesture() }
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
        const d = Math.max(-first, (Math.abs(a - l.start - dt) <= Math.abs(b - l.start - dt) ? a : b) - l.start)
        updateLayers(ids, (x) => ({ ...x, start: orig.get(x.id)!.start + d, end: orig.get(x.id)!.end + d }), 'bar')
      } else if (part === 'l') {
        const start = Math.max(0, Math.min(l.end - 0.05, snap(l.start + dt, near, ids, ev.altKey))), d = start - l.start
        // Keyframes stay where they are on the timeline while the edge moves.
        const tracks = Object.fromEntries(Object.entries(l.tracks).map(([n, ks]) => [n, ks.map((q) => ({ ...q, t: q.t - d }))]))
        updateLayers(ids, (x) => ({ ...x, start, tracks }), 'bar')
      } else updateLayers(ids, (x) => ({ ...x, end: Math.max(l.start + 0.05, snap(l.end + dt, near, ids, ev.altKey)) }), 'bar')
    })
  }
  const keyDown = (e: PE, id: string, prop: string, t: number, start: number, length: number, locked: boolean) => {
    if (e.button) return
    e.stopPropagation()
    select([id], { layer: id, prop, t })
    if (locked) return
    const orig = keysOf(id, prop), whole = e.shiftKey
    gesture(e, (dt, ev) => {
      const nt = Math.max(0, Math.min(length, snap(start + t + dt, 7 / pps, [], ev.altKey) - start)), d = nt - t
      // Shift moves this keyframe and all that follow, which keeps the rhythm of a finished move.
      const next = orig.map((q) => (q.t === t || (whole && q.t > t) ? { ...q, t: q.t + d } : q)).sort((x, y) => x.t - y.t)
      if (next.some((q, i) => q.t > length + 0.001 || (i > 0 && q.t - next[i - 1].t < 0.004))) return
      updateAnimated(id, (x) => ({ ...x, tracks: { ...x.tracks, [prop]: next } }), 'key')
      select([id], { layer: id, prop, t: t + d })
    })
  }
  const keyRow = (id: string, prop: string, keys: Keyframe[], start: number, length: number, locked: boolean) => (
    <div className="trow krow" key={id + prop}>
      <div className="thead">{PROP_NAMES[prop]}</div>
      <div className="lane">
        {keys.map((q) => <button type="button" key={q.t} aria-label={`${PROP_NAMES[prop]} keyframe at ${(start + q.t).toFixed(2)} s`} title="Drag to move. Shift+drag moves all that follow." className={`key${key?.layer === id && key.prop === prop && key.t === q.t ? ' on' : ''}`} style={{ left: (start + q.t) * pps }}
          onPointerDown={(e) => keyDown(e, id, prop, q.t, start, length, locked)} onDoubleClick={() => seek(start + q.t)} />)}
      </div>
    </div>
  )

  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120], tick = steps.find((s) => s * pps > 56) ?? 300
  const rows = rowsOf(p).reverse(), camOn = selected[0] === CAMERA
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
          <select aria-label="Playback speed" title="Playback speed. Exports are not affected." value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{[0.1, 0.25, 0.5, 1, 2].map((v) => <option key={v} value={v}>{v}×</option>)}</select>
          <b className="clock" ref={clock} />
          <span className="dim">/ {clockText(p.duration, p.fps)}</span>
        </div>
        <span className="grow" />
        <button type="button" className="mini" title="Move the selected layers up (Ctrl+])" aria-label="Move up" disabled={!selected.length} onClick={() => reorder(1)}><Icon name="up" /></button>
        <button type="button" className="mini" title="Move the selected layers down (Ctrl+[)" aria-label="Move down" disabled={!selected.length} onClick={() => reorder(-1)}><Icon name="down" /></button>
        <label className="zoom">Zoom<input type="range" min={0} max={1} step={0.01} value={Math.log(zoom) / Math.log(60)} onChange={(e) => setZoom(60 ** Number(e.target.value))} /></label>
      </div>
      <div className="tbox" ref={box}>
        <div className="tin" style={{ width: HEAD + width + 24 }}>
          <div className="ruler" onPointerDown={scrub} onPointerMove={scrub}>
            <span className="thead" />
            <div className="ticks">
              {range && <s style={{ left: range.a * pps, width: (range.b - range.a) * pps }} />}
              {Array.from({ length: Math.floor(p.duration / tick) + 1 }, (_, i) => <i key={i} style={{ left: i * tick * pps }}>{Number((i * tick).toFixed(2))}s</i>)}
              {p.markers.map((m) => <b key={m} style={{ left: m * pps }} title="Marker. Double-click to remove." onDoubleClick={() => update((q) => ({ ...q, markers: q.markers.filter((x) => x !== m) }))} />)}
            </div>
          </div>
          <div className={`trow camrow${camOn ? ' sel' : ''}`}>
            <div className="thead"><button type="button" className="nm" title="Select the camera (C)" onClick={() => select([CAMERA])}><i>⌖</i>Camera</button></div>
            <div className="lane" onPointerDown={(e) => { if (!e.button) select([CAMERA]) }}>
              {!camOn && [...new Set(CAM_PROPS.flatMap((n) => (p.camera.tracks[n] ?? []).map((q) => q.t)))].map((t) => <span key={t} className="key mini-key" style={{ left: t * pps }} />)}
              {camOn && !Object.keys(p.camera.tracks).length && <em>No keyframes yet. Use Quick moves or ◆ on the right.</em>}
            </div>
          </div>
          {camOn && CAM_PROPS.filter((n) => p.camera.tracks[n]?.length).map((n) => keyRow(CAMERA, n, p.camera.tracks[n]!, 0, p.duration, false))}
          {!rows.length && <p className="tempty">No layers yet. Add text from the toolbar, or click a preset.</p>}
          {rows.map((row) => {
            const ls = p.layers.filter((l) => l.row === row), one = ls.find((l) => selected.includes(l.id)), first = one ?? ls[0], ids = ls.map((l) => l.id)
            const open = selected.length === 1 && one ? ANIM_PROPS.filter((n) => one.tracks[n]?.length) : []
            const flag = (o: Partial<Layer>) => update((q) => ({ ...q, layers: q.layers.map((l) => (l.row === row ? ({ ...l, ...o } as Layer) : l)) }))
            return (
              <div key={row}>
                <div className={`trow${one ? ' sel' : ''}`}>
                  <div className="thead">
                    <button type="button" className="nm" title={ls.length > 1 ? 'Select all layers in this row' : first.name} onClick={() => { const cur = get().selected.filter((i) => i !== CAMERA); select(!isMulti() ? ids : ids.every((i) => cur.includes(i)) ? cur.filter((i) => !ids.includes(i)) : [...new Set([...cur, ...ids])]); if (ls.length > 1) say(`${ls.length} layers selected. Edits apply to all of them.`) }}>
                      <i>{first.type === 'text' ? 'T' : first.type === 'image' ? '▣' : '◆'}</i>{first.name}{ls.length > 1 && <em>{ls.length}</em>}
                    </button>
                    <button type="button" className="eye" aria-label={first.locked ? 'Unlock' : 'Lock'} title={first.locked ? 'Unlock' : 'Lock'} aria-pressed={first.locked} onClick={() => flag({ locked: !first.locked })}><Icon name={first.locked ? 'lock' : 'open'} /></button>
                    <button type="button" className="eye" aria-label={first.visible ? 'Hide' : 'Show'} title={first.visible ? 'Hide' : 'Show'} aria-pressed={!first.visible} onClick={() => flag({ visible: !first.visible })}><Icon name={first.visible ? 'eye' : 'hidden'} /></button>
                  </div>
                  <div className="lane" onPointerDown={(e) => { if (!e.shiftKey && !e.button) select([]) }}>
                    {ls.map((l) => (
                      <div key={l.id} className={`bar ${l.type}${selected.includes(l.id) ? ' on' : ''}${l.visible ? '' : ' hid'}`} style={{ left: l.start * pps, width: Math.max(3, (l.end - l.start) * pps) }} onPointerDown={(e) => barDown(e, l, 'move')}>
                        <u className="l" onPointerDown={(e) => barDown(e, l, 'l')} /><span>{l.type === 'text' ? l.text.replace(/\n/g, ' ') : l.name}</span><u className="r" onPointerDown={(e) => barDown(e, l, 'r')} />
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
        </div>
      </div>
    </section>
  )
}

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
  return <div className="trow arow"><button type="button" className="thead nm" onClick={() => select([])}><i>♪</i>{name}</button><canvas ref={ref} style={{ width }} /></div>
}
