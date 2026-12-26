import { beatsOf } from '../engine/tempo'
import { openMenu } from './ContextMenu'
import { propMenu } from './menus'
import { useState } from 'react'
import { openDialog, say } from '../actions'
import { buildFlight, cameraMove, frameAll, frameLayer, keyTarget, type CameraMove, type Flight, type FlightLayout } from '../engine/camera'
import { keyAt, propAt, toggleKey, withProp } from '../engine/keyframes'
import { makeCamera, REST_CAMERA } from '../engine/project'
import type { Camera, CamProp } from '../engine/types'
import { now, seek, usePlayer } from '../player'
import { CAMERA, get, project, select, update, useStore } from '../store'
import { Ease } from './Curve'
import { Check, Num, Pick, Section } from './fields'
import { KeyEditor } from './KeyEditor'

const MOVES: [CameraMove, string, string][] = [
  ['push', 'Push in', 'Slow zoom towards the text over the whole project'], ['pull', 'Pull out', 'Slow zoom away over the whole project'], ['drift', 'Drift', 'Slow slide to the right'],
  ['orbit', 'Tilt', 'Slow turn from one side to the other'], ['beats', 'Punch on beats', 'A quick zoom on every marker'], ['hit', 'Shake here', 'A short shake at the playhead'],
]
const LAYOUTS: [FlightLayout, string][] = [['keep', 'Keep positions'], ['row', 'In a row'], ['stairs', 'Stairs'], ['tumble', 'Turning corners'], ['spiral', 'Spread around'], ['depth', 'Into the distance']]
// Kept while the program runs, so the settings survive a change of selection.
let lastFlight: Flight = { layout: 'tumble', travel: 0.6, fill: 0.7, ease: 'power(inOut,4)', overview: true, stay: true }

const setCamera = (fn: (c: Camera) => Camera, tag = '') => update((p) => ({ ...p, camera: fn(p.camera) }), tag)

/** Adds camera keyframes at the playhead that show the selected layers (or everything). */
export function frameSelection() {
  const p = project(), ls = p.layers.filter((l) => get().selected.includes(l.id)), t = now()
  if (!p.layers.length) return
  const to = ls.length === 1 ? frameLayer(p, ls[0], 0.7, t) : frameAll(p, ls.length ? ls : p.layers)
  setCamera((c) => keyTarget(c, t, to, 'easeInOut'))
  say(ls.length ? 'Camera keyframes added: the selection fills the frame here.' : 'Camera keyframes added: everything is in the frame here.')
}

export function CameraPane() {
  const cam = useStore((s) => s.project.camera), time = usePlayer((s) => s.time), layers = useStore((s) => s.project.layers), marks = useStore((s) => beatsOf(s.project).length)
  const [flight, setFlightState] = useState(lastFlight), [pick, setPick] = useState<string>('text')
  const setFlight = (o: Partial<Flight>) => { lastFlight = { ...flight, ...o }; setFlightState(lastFlight) }
  const rows = [...new Map(layers.map((l) => [l.row, l.name])).entries()].filter(([r]) => layers.filter((l) => l.row === r).length > 1)
  const ids = layers.filter((l) => !l.pinned && (pick === 'text' ? l.type === 'text' : pick === 'all' || l.row === pick)).map((l) => l.id)
  const num = (p: CamProp, label: string, step: number, min?: number, max?: number) => (
    <Num key={p} label={label} step={step} min={min} max={max} value={propAt(cam, p, time)} onChange={(v) => setCamera((c) => withProp(c, p, now(), v), 'cam' + p)} onMenu={(e) => openMenu(e, ...propMenu(CAMERA, p, label, now(), []))}
      extra={<button type="button" className={`kf${cam.tracks[p] ? ' on' : ''}${keyAt(cam, p, time) ? ' here' : ''}`} title={keyAt(cam, p, time) ? 'Remove this keyframe' : 'Add a keyframe at the playhead'} aria-label={`Keyframe for camera ${label}`}
        onPointerDown={(e) => e.stopPropagation()} onClick={() => setCamera((c) => toggleKey(c, p, now()))}>◆</button>} />
  )
  return (
    <>
      <div className="who"><b>Camera</b><span>Drag the preview to pan, wheel to zoom</span></div>
      <KeyEditor id={CAMERA} length={project().duration} />
      <Section title="Position" extra={<button type="button" className="link" title="Keyframe position, zoom and rotation here (K)" onClick={keyAll}>Key all</button>}>
        {num('x', 'X', 1)}{num('y', 'Y', 1)}{num('zoom', 'Zoom', 0.01, 0.01, 50)}{num('rotation', 'Rotation (°)', 1)}{num('z', 'Forward', 10)}{num('shake', 'Shake', 1, 0, 500)}
        <div className="row wide"><button type="button" onClick={frameSelection}>Show everything here</button><button type="button" onClick={resetCamera}>Reset</button></div>
      </Section>
      <Section title="Quick moves">
        <div className="wide moves" data-f="Quick camera moves">{MOVES.map(([m, name, note]) => <button type="button" key={m} title={note} onClick={() => {
          if (m === 'beats' && !marks) { say('Set the beat first: Audio > Set the beat, or Detect beats.', true); return }
          setCamera(() => cameraMove(project(), m, now()))
          say(`${name} added. Its keyframes are in the Camera row of the timeline.`)
        }}>{name}</button>)}</div>
      </Section>
      <Section title="Fly through layers">
        <p className="note wide">The camera visits each layer in turn. To visit single words, use Edit &gt; Split into words first.</p>
        <Pick label="Visit" value={pick} onChange={setPick} options={[['text', 'All text'], ['all', 'All layers'], ...rows]} />
        <Pick label="Arrange" value={flight.layout} onChange={(v) => setFlight({ layout: v as FlightLayout })} options={LAYOUTS} />
        <Num label="Travel time (s)" value={flight.travel} step={0.05} min={0.05} max={20} onChange={(travel) => setFlight({ travel })} />
        <Num label="Size in frame" value={flight.fill} step={0.05} min={0.05} max={3} onChange={(fill) => setFlight({ fill })} />
        <Check label="End on everything" value={flight.overview} onChange={(overview) => setFlight({ overview })} />
        <Check label="Layers stay visible" value={flight.stay} onChange={(stay) => setFlight({ stay })} />
        <Ease value={flight.ease} onChange={(ease) => setFlight({ ease })} />
        <div className="row wide"><button type="button" className="go" disabled={!ids.length} onClick={() => { update((p) => buildFlight(p, ids, flight)); seek(0); select([CAMERA]); say(`Flight through ${ids.length} layers built. Press Space to watch it.`) }}>Build flight through {ids.length} layers</button></div>
      </Section>
      <Section title="Lens" open={cam.props.dof > 0 || !!cam.tracks.dof}>
        {num('dof', 'Depth blur', 0.5, 0, 100)}{num('focus', 'Focus depth', 10)}
        <p className="note wide">Layers whose Depth differs from the focus get blurred. Depth is under Transform of each layer.</p>
      </Section>
      <p className="note pad"><button type="button" className="link" onClick={() => openDialog('help')}>How the camera works</button></p>
    </>
  )
}

/** Keyframes the camera's whole position at the playhead. */
export function resetCamera() { setCamera(makeCamera); say('Camera reset.') }
export function keyAll() {
  const t = now()
  setCamera((c) => (Object.keys(REST_CAMERA) as CamProp[]).filter((p) => ['x', 'y', 'z', 'zoom', 'rotation'].includes(p)).reduce((o, p) => (keyAt(o, p, t) ? o : toggleKey(o, p, t)), c))
}
