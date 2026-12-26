import type { ReactNode } from 'react'
import { beatFromMusic, changeBeatHere, openBeat, openTab, pickAudio, setBeat, snapToBeat, tapBeat, saveStyle, useUi, say, setPresetTab } from '../actions'
import { desktop } from '../desktop'
import { curveOf, makePath } from '../engine/curve'
import { keyAt, propAt, toggleKey, withProp } from '../engine/keyframes'
import { IN_OUT, LOOPS, makeAnim, makeLoop } from '../engine/presets'
import { alignLayer, closeCircle, fitText, type AlignTo } from '../engine/layers'
import { canHave, EFFECTS, makeCopies, makeDepth, makeMark, makeSplit, markColor, unitOf } from '../engine/effects'
import { PATTERN } from '../engine/look'
import { barLength, beatLength, editPart, firstBars, isHit, partAt, removePart, RHYTHMS, spread, stepLength, stepsOf, timeOfBar } from '../engine/tempo'
import { COUNTER } from '../engine/text'
import { layerBox, layoutOf } from '../engine/render'
import type { AnimProp, AnimSpec, Copies, Counter, Depth, FromState, Layer, Look, Mark, Paint, Pattern, Project, Split, Tempo, TempoPart, TextLayer, TextPath } from '../engine/types'
import { seek, usePlayer } from '../player'
import { CAMERA, get, rowsOf, update, updateLayers, useStore } from '../store'
import { CameraPane } from './CameraPane'
import { CodePane, CodeSection } from './CodePane'
import { Ease } from './Curve'
import { Check, Color, Num, Pick, Section, Seg } from './fields'
import { FontPicker } from './FontPicker'
import { openMenu } from './ContextMenu'
import { Icon } from './icons'
import { propMenu } from './menus'
import { KeyEditor } from './KeyEditor'

const UNITS: [string, string][] = [['char', 'Letter'], ['word', 'Word'], ['line', 'Line'], ['layer', 'Whole']]
const ALIGN: [AlignTo, string][] = [['left', 'Align left'], ['centerX', 'Center horizontally'], ['right', 'Align right'], ['top', 'Align top'], ['centerY', 'Center vertically'], ['bottom', 'Align bottom']]
const SIZES: [string, string][] = [['1920x1080', '16:9 landscape'], ['1080x1920', '9:16 vertical'], ['1080x1080', '1:1 square'], ['1080x1350', '4:5 portrait'], ['3840x2160', '4K landscape'], ['2160x3840', '4K vertical']]

export function Inspector() {
  const selected = useStore((s) => s.selected), project = useStore((s) => s.project)
  const layer = project.layers.find((l) => l.id === selected[0])
  const tab = useUi().right
  return <>
    <div className="ptabs" role="tablist">
      <button type="button" role="tab" className="ptab" aria-selected={tab === 'props'} onClick={() => openTab('props')}>Properties</button>
      <button type="button" role="tab" className="ptab" aria-selected={tab === 'code'} onClick={() => openTab('code')}>Code</button>
    </div>
    {tab === 'code' ? <CodePane key={layer?.id} layer={layer} /> : <div className="props">{selected[0] === CAMERA ? <CameraPane /> : layer ? <LayerProps key={layer.id} layer={layer} count={selected.length} project={project} /> : <ProjectProps p={project} />}</div>}
  </>
}

function ProjectProps({ p }: { p: Project }) {
  const set = (o: Partial<Project>, tag = '') => update((q) => ({ ...q, ...o }), tag)
  const size = `${p.width}x${p.height}`, bg = p.background, setBg = (o: Partial<Project['background']>) => set({ background: { ...bg, ...o } }, 'bg')
  const q = bg.pattern, setP = (o: Partial<Pattern>) => setBg({ pattern: { ...q!, ...o } }), look = (o: Partial<Look>) => set({ look: { ...p.look, ...o } }, 'look')
  const a = p.audio, setA = (o: object) => a && set({ audio: { ...a, ...o } }, 'audio' + Object.keys(o))
  return (
    <>
      <div className="who"><b>Project</b><span>Click a layer to edit it</span></div>
      <Section title="Canvas">
        <label className="fld wide"><span>Name</span><input type="text" value={p.name} onChange={(e) => set({ name: e.target.value }, 'name')} /></label>
        <Pick label="Format" wide value={SIZES.some(([v]) => v === size) ? size : 'custom'} options={[...SIZES, ['custom', 'Custom size']]}
          onChange={(v) => { const [w, h] = v.split('x').map(Number); if (h) set({ width: w, height: h }) }} />
        <Num label="Width" value={p.width} min={16} max={4096} onChange={(v) => set({ width: Math.round(v) }, 'w')} />
        <Num label="Height" value={p.height} min={16} max={4096} onChange={(v) => set({ height: Math.round(v) }, 'h')} />
        <Pick label="Frames per second" value={String(p.fps)} options={['24', '25', '30', '50', '60'].map((f) => [f, f])} onChange={(v) => set({ fps: Number(v) })} />
        <Num label="Duration (s)" value={p.duration} step={0.1} min={0.1} max={1200} onChange={(v) => set({ duration: v }, 'dur')} />
      </Section>
      <Section title="Background">
        <div className="wide"><Seg label="Background type" value={bg.type} onChange={(type) => setBg({ type })} options={[['solid', 'Solid'], ['gradient', 'Gradient'], ['transparent', 'None']]} /></div>
        {bg.type !== 'transparent' && <Color label="Color" value={bg.color} onChange={(color) => setBg({ color })} />}
        {bg.type === 'gradient' && <><Color label="Second color" value={bg.color2} onChange={(color2) => setBg({ color2 })} /><Num label="Angle (°)" value={bg.angle} step={5} onChange={(angle) => setBg({ angle })} /></>}
        {bg.type === 'transparent' && <p className="note wide">Kept in PNG and WebM{desktop ? ', ProRes' : ''}. MP4 and GIF use black.</p>}
        <Pick label="Moving pattern" wide value={q?.kind ?? ''} options={[['', 'None'], ['dots', 'Dots'], ['grid', 'Grid'], ['stripes', 'Stripes'], ['checker', 'Checkerboard'], ['rays', 'Rays'], ['glow', 'Soft lights']]} onChange={(v) => setBg({ pattern: v ? { ...(q ?? PATTERN), kind: v as Pattern['kind'] } : null })} />
        {q && <>
          <Color label="Pattern color" value={q.color} onChange={(color) => setP({ color })} /><Num label="Pattern opacity" value={q.opacity} step={0.02} min={0} max={1} onChange={(opacity) => setP({ opacity })} />
          <Num label="Pattern size" value={q.size} min={8} max={2000} onChange={(size) => setP({ size })} /><Num label="Pattern speed" value={q.speed} step={5} min={-2000} max={2000} onChange={(speed) => setP({ speed })} /><Num label="Pattern angle (°)" value={q.angle} step={5} onChange={(angle) => setP({ angle })} />
        </>}
      </Section>
      <BeatProps tempo={p.tempo} audio={!!a} />
      <Section title="Finish">
        <Num label="Film grain" value={p.look.grain} step={0.02} min={0} max={1} onChange={(grain) => look({ grain })} />
        <Num label="Dark corners" value={p.look.vignette} step={0.02} min={0} max={1} onChange={(vignette) => look({ vignette })} />
        <Num label="Scan lines" value={p.look.scanlines} step={0.02} min={0} max={1} onChange={(scanlines) => look({ scanlines })} />
      </Section>
      <Section title="Music">
        {a ? <>
          <p className="note wide">{p.assets[a.asset]?.name}</p>
          <Num label="Starts at (s)" value={a.start} step={0.05} min={0} onChange={(start) => setA({ start })} />
          <Num label="Skip intro (s)" value={a.trim} step={0.1} min={0} onChange={(trim) => setA({ trim })} />
          <Num label="Volume" value={a.volume} step={0.05} min={0} max={2} onChange={(volume) => setA({ volume })} />
          <Num label="Fade out (s)" value={a.fadeOut} step={0.1} min={0} onChange={(fadeOut) => setA({ fadeOut })} />
          <div className="row wide"><button type="button" onClick={() => void pickAudio()}>Replace</button><button type="button" onClick={() => set({ audio: null })}>Remove</button></div>
        </> : <div className="row wide"><button type="button" onClick={() => void pickAudio()}>Add music</button></div>}
      </Section>
    </>
  )
}

const DIVS: [string, string][] = [['0', 'Bars only'], ['1', 'Beats'], ['2', '2 per beat'], ['3', '3 per beat (triplets)'], ['4', '4 per beat'], ['5', '5 per beat'], ['6', '6 per beat'], ['7', '7 per beat'], ['8', '8 per beat']]
function BeatProps({ tempo, audio }: { tempo: Tempo | null; audio: boolean }) {
  const want = useUi().beat
  if (!tempo) return <div id="beat"><Section title="Beat"><p className="note wide">Enter a tempo and a time signature, and everything snaps to it.</p><div className="row wide"><button type="button" onClick={() => openBeat()}>Set the beat</button>{audio && <button type="button" onClick={beatFromMusic}>From the music</button>}</div></Section></div>
  const i = Math.min(want, tempo.parts.length - 1), q = tempo.parts[i], bars = firstBars(tempo.parts), n = stepsOf(q), hits = Array.from({ length: n }, (_, k) => isHit(q, k))
  const save = (t: Tempo | null, tag = '') => update((p) => ({ ...p, tempo: t }), tag)
  const set = (o: Partial<TempoPart>) => save(editPart(tempo, i, o), 'beat' + i + Object.keys(o)[0])
  const hit = (list: boolean[]) => set({ hits: list.every(Boolean) ? null : list.map((v) => (v ? '1' : '0')).join('') })
  const now = RHYTHMS.find((r) => (r.hits(q) ?? '1'.repeat(n)) === hits.map((v) => (v ? '1' : '0')).join(''))
  return (
    <div id="beat"><Section title="Beat" extra={<button type="button" className="link" onClick={() => save(null)}>Remove</button>}>
      <div className="wide parts" role="group" aria-label="Parts of the beat">
        {tempo.parts.map((x, k) => <button type="button" key={k} aria-pressed={k === i} onClick={() => { setBeat(k); seek(x.at, true) }}><span>Bar {bars[k]}</span><b>{x.bpm} BPM</b><span>{x.beats}/{x.unit}</span></button>)}
        <button type="button" title="Starts a new part at the playhead (Shift+B)" onClick={changeBeatHere}>+ Change the beat at the playhead</button>
      </div>
      <Num label="BPM" value={q.bpm} step={1} min={20} max={400} onChange={(bpm) => set({ bpm })} />
      <div className="fld"><span>Find it</span><div className="row tight"><button type="button" title="Click in time with the music" onClick={() => tapBeat(i)}>Tap</button><button type="button" onClick={() => set({ bpm: Math.max(20, q.bpm / 2) })}>÷2</button><button type="button" onClick={() => set({ bpm: Math.min(400, q.bpm * 2) })}>×2</button></div></div>
      <Num label="Beats in a bar" value={q.beats} min={1} max={32} onChange={(v) => set({ beats: Math.round(v) })} />
      <Pick label="Beat is a" value={String(q.unit)} options={[['1', 'Whole note'], ['2', 'Half (x/2)'], ['4', 'Quarter (x/4)'], ['8', 'Eighth (x/8)'], ['16', 'Sixteenth (x/16)']]} onChange={(v) => set({ unit: Number(v) })} />
      {i ? <Num label="Starts at bar" value={bars[i]} min={bars[i - 1] + 1} onChange={(v) => set({ at: timeOfBar(tempo, i, Math.round(v)) })} /> : null}
      <Num label={i ? 'Starts at (s)' : 'First beat (s)'} value={q.at} step={0.01} min={0} onChange={(at) => set({ at })} />
      <Pick label="Snap to" value={String(q.div)} options={DIVS} onChange={(v) => set({ div: Number(v) })} />
      {q.div > 0 && q.div % 2 === 0 && <Num label="Swing" value={q.swing} step={0.01} min={0} max={1} onChange={(swing) => set({ swing })} />}
      {n > 1 && <>
        <Pick label="Rhythm" wide value={now?.id ?? 'own'} options={[...RHYTHMS.map((r): [string, string] => [r.id, r.name]), ...(now ? [] : [['own', 'Your own'] as [string, string]])]} onChange={(v) => { const r = RHYTHMS.find((x) => x.id === v); if (r) { const h = r.hits(q); set({ hits: h?.includes('1') ? h : null }) } }} />
        <div className="wide steps" role="group" aria-label="Steps of a bar">{hits.map((on, k) => <button type="button" key={k} aria-pressed={on} aria-label={`Step ${k + 1}`} title={`Step ${k + 1}: click to use or skip it`} className={k % Math.max(1, q.div) === 0 ? 'first' : ''} onClick={() => { const next = hits.map((v, j) => (j === k ? !v : v)); if (next.some(Boolean)) hit(next) }} />)}</div>
        <Num label="Hits, evenly spread" value={hits.filter(Boolean).length} min={1} max={n} onChange={(v) => set({ hits: Math.round(v) >= n ? null : spread(Math.round(v), n) })} />
      </>}
      <Check label="Snap to the beat" value={tempo.snap} onChange={(snap) => save({ ...tempo, snap })} />
      <p className="note wide">A bar lasts {Number(barLength(q).toFixed(3))} s, a step {Number(stepLength(q).toFixed(3))} s. Hold Alt to move freely.</p>
      <div className="row wide">{audio && <button type="button" onClick={beatFromMusic}>From the music</button>}{i > 0 && <button type="button" onClick={() => { save(removePart(tempo, i)); setBeat(i - 1) }}>Remove this part</button>}</div>
    </Section></div>
  )
}

/** Tempo that applies where a layer starts. */
const tempoOf = (l: Layer): TempoPart | null => { const { tempo } = get().project; return tempo && tempo.parts[partAt(tempo, l.start)] }

function LayerProps({ layer: l, count, project }: { layer: Layer; count: number; project: Project }) {
  const time = usePlayer((s) => s.time), t = Math.min(l.end, Math.max(l.start, time)) - l.start
  const selected = useStore((s) => s.selected)
  // An edit reaches every selected layer of the same type, so a whole lyric row can be restyled at once.
  const put = (o: object, tag = '') => updateLayers(selected, (x) => (x.type === l.type ? ({ ...x, ...o } as Layer) : x), tag + Object.keys(o))
  const only = (o: object, tag = '') => updateLayers([l.id], (x) => ({ ...x, ...o }) as Layer, tag + Object.keys(o))
  const prop = (name: AnimProp, label: string, step: number, min?: number, max?: number) => (
    <Num key={name} label={label} step={step} min={min} max={max} value={propAt(l, name, t)} onMenu={(e) => openMenu(e, ...propMenu(l.id, name, label, t, selected))}
      onChange={(v) => updateLayers(selected, (x) => withProp(x, name, Math.min(x.end, Math.max(x.start, time)) - x.start, v), 'p' + name)}
      extra={<button type="button" className={`kf${l.tracks[name] ? ' on' : ''}${keyAt(l, name, t) ? ' here' : ''}`} title={keyAt(l, name, t) ? 'Remove this keyframe' : 'Add a keyframe at the playhead'} aria-label={`Keyframe for ${label}`}
        onPointerDown={(e) => e.stopPropagation()} onClick={() => updateLayers([l.id], (x) => toggleKey(x, name, t))}>◆</button>} />
  )
  const curve = (o: Partial<TextPath>) => updateLayers(selected, (x) => (x.type === 'text' && x.path ? { ...x, path: { ...x.path, ...o } } : x), 'curve' + Object.keys(o))
  /** Keyframes that take the text around the circle once, or from before the start of the curve to behind its end. */
  const travel = () => {
    updateLayers(selected, (x) => {
      if (x.type !== 'text' || !x.path) return x
      const w = layoutOf(x).groups.layer[0].w, c = curveOf(x.path, x.props.bend, w, x.align), len = x.end - x.start
      const [a, b] = x.path.kind === 'circle' ? [0, 2 * Math.PI * x.path.radius * (x.path.inside ? -1 : 1)] : x.path.kind === 'free' ? [c.from - w / 2, c.to + w / 2] : [-w, w]
      return { ...x, tracks: { ...x.tracks, along: [{ t: 0, v: Math.round(a * 10) / 10, ease: 'linear' }, { t: len, v: Math.round(b * 10) / 10, ease: 'linear' }] } }
    })
    say('Two keyframes added to Along the curve. Press Space to watch.')
  }
  return (
    <fieldset disabled={l.locked}>
      <div className="who"><input type="text" aria-label="Layer name" className="pname" value={l.name} onChange={(e) => only({ name: e.target.value }, 'n')} /><span>{count > 1 ? `${count} layers, edited together` : l.type}{l.locked ? ' · locked' : ''}</span></div>
      <KeyEditor id={l.id} length={l.end - l.start} />
      <div className="aligns" role="group" aria-label="Align to the canvas">
        {ALIGN.map(([to, name]) => <button type="button" key={to} title={name} aria-label={name} onClick={() => updateLayers(selected, (x) => alignLayer(project, x, to))}><Icon name={`a${to}`} /></button>)}
        <span className="grow" />
        <button type="button" title="Keep this look and motion for other projects (Workspace)" onClick={saveStyle}>Save style</button>
      </div>
      {l.type === 'text' && <TextProps l={l} put={put} only={only} project={project} />}
      {l.type === 'text' && (
        <Section title="Curve">
          <Pick label="Follow" wide value={l.path?.kind ?? ''} options={[['', 'Straight line'], ['arc', 'Arc'], ['circle', 'Circle'], ['wave', 'Wave'], ['free', 'Free curve']]}
            onChange={(v) => updateLayers(selected, (x) => (x.type !== 'text' ? x : { ...x, path: v ? { ...(x.path ?? makePath('arc', x.size)), kind: v as TextPath['kind'] } : null }))} />
          {l.path && <>
            {l.path.kind === 'arc' && prop('bend', 'Bend (°)', 1, -720, 720)}
            {l.path.kind === 'circle' && <><Num label="Radius" value={l.path.radius} min={1} max={20000} onChange={(radius) => curve({ radius })} /><Check label="Inside, along the bottom" value={l.path.inside} onChange={(inside) => curve({ inside })} /></>}
            {l.path.kind === 'wave' && <><Num label="Wave height" value={l.path.height} onChange={(height) => curve({ height })} /><Num label="Wave length" value={l.path.length} min={10} onChange={(length) => curve({ length })} /></>}
            {l.path.kind === 'free' && <p className="note wide">Drag the four yellow handles in the preview.</p>}
            {prop('along', 'Along the curve', 1)}
            <div className="row wide">{l.path.kind === 'circle' && <button type="button" title="Set the radius so that the text goes around exactly once" onClick={() => updateLayers(selected, (x) => (x.type === 'text' ? closeCircle(x) : x))}>Close the circle</button>}<button type="button" title="Adds two keyframes to Along the curve. Change them in the timeline." onClick={travel}>{l.path.kind === 'circle' ? 'Turn once around' : 'Run along the curve'}</button></div>
          </>}
        </Section>
      )}
      {l.type === 'shape' && (
        <Section title="Shape">
          <Pick label="Kind" value={l.shape} options={[['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'], ['star', 'Star'], ['polygon', 'Polygon'], ['line', 'Line'], ['arrow', 'Arrow'], ['bubble', 'Speech bubble'], ['heart', 'Heart'], ['cross', 'Plus']]} onChange={(shape) => put({ shape })} />
          <Num label="Width" value={l.w} min={1} onChange={(w) => put({ w })} />
          {l.shape !== 'line' && <Num label="Height" value={l.h} min={1} onChange={(h) => put({ h })} />}
          {(l.shape === 'rect' || l.shape === 'bubble') && <Num label="Corner radius" value={l.radius} min={0} onChange={(radius) => put({ radius })} />}
          {(l.shape === 'star' || l.shape === 'polygon') && <Num label="Points" value={l.points} step={1} min={3} max={40} onChange={(v) => put({ points: Math.round(v) })} />}
        </Section>
      )}
      {l.type === 'text' && <MarkProps l={l} put={put} />}
      {l.type === 'image' && <Section title="Image"><Num label="Width" value={l.w} min={1} onChange={(w) => put({ w, h: (l.h / l.w) * w })} /><Num label="Height" value={l.h} min={1} onChange={(h) => put({ h, w: (l.w / l.h) * h })} /></Section>}
      <Section title="Transform">
        {prop('x', 'X', 1)}{prop('y', 'Y', 1)}{prop('rotation', 'Rotation (°)', 1)}{prop('scale', 'Scale', 0.01, 0, 100)}{prop('opacity', 'Opacity', 0.01, 0, 1)}{prop('blur', 'Blur', 0.5, 0, 500)}{prop('z', 'Depth', 10)}{prop('skew', 'Slant (°)', 1, -80, 80)}{prop('sx', 'Stretch X', 0.01, -20, 20)}{prop('sy', 'Stretch Y', 0.01, -20, 20)}
        {l.type === 'text' && prop('tracking', 'Letter spacing', 0.5)}
        <Check label="Ignore the camera" value={l.pinned} onChange={(pinned) => put({ pinned })} />
      </Section>
      <Motion phase="in" title="In" l={l} put={put} />
      <LoopProps l={l} put={put} />
      <Motion phase="out" title="Out" l={l} put={put} />
      <CodeSection layer={l} />
      {l.type !== 'image' && (
        <Section title="Fill and outline">
          {!(l.type === 'shape' && l.shape === 'line') && <PaintProps value={l.fill} onChange={(fill) => put({ fill })} />}
          <Num label="Outline width" value={l.strokeWidth} step={0.5} min={0} onChange={(strokeWidth) => put({ strokeWidth })} />
          <Color label="Outline color" value={l.stroke} onChange={(stroke) => put({ stroke })} />
          {prop('mix', 'Color blend', 0.01, 0, 1)}
          <Color label="Blend to" value={l.tint} onChange={(tint) => put({ tint })} />
          {l.type === 'shape' && l.strokeWidth > 0 && <>
            {prop('trimStart', 'Line start', 0.01, 0, 1)}{prop('trimEnd', 'Line end', 0.01, 0, 1)}{l.shape !== 'line' && prop('trimShift', 'Line shift', 0.01)}
            <Check label="Round ends" value={l.round} onChange={(round) => put({ round })} />
            <Num label="Dash" value={l.dash} min={0} onChange={(dash) => put({ dash })} />
            {l.dash > 0 && <><Num label="Gap" value={l.gap} min={0} onChange={(gap) => put({ gap })} /><Num label="Dash speed" value={l.march} step={5} onChange={(march) => put({ march })} /></>}
            <div className="row wide"><button type="button" title="Adds two keyframes to Line end" onClick={() => updateLayers(selected, (x) => (x.type === 'shape' ? { ...x, tracks: { ...x.tracks, trimEnd: [{ t: 0, v: 0, ease: 'easeInOut' }, { t: Math.min(1.2, x.end - x.start), v: 1, ease: 'easeInOut' }] } } : x))}>Draw the line</button></div>
          </>}
        </Section>
      )}
      <EffectProps l={l} put={put} strength={prop('fx', 'Effect strength', 0.01, -10, 10)} />
      <Section title="Shadow, blend and mask" open={!!l.shadow || !!l.mask || l.blend !== 'source-over'}>
        <Check label="Shadow or glow" value={!!l.shadow} onChange={(v) => put({ shadow: v ? { color: '#000000', blur: 30, x: 0, y: 10 } : null })} />
        {l.shadow && <>
          <Color label="Color" value={l.shadow.color} onChange={(color) => put({ shadow: { ...l.shadow!, color } })} />
          <Num label="Softness" value={l.shadow.blur} min={0} onChange={(blur) => put({ shadow: { ...l.shadow!, blur } })} />
          <Num label="Shift X" value={l.shadow.x} onChange={(x) => put({ shadow: { ...l.shadow!, x } })} />
          <Num label="Shift Y" value={l.shadow.y} onChange={(y) => put({ shadow: { ...l.shadow!, y } })} />
        </>}
        <Pick label="Blend" wide value={l.blend} options={[['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['lighter', 'Add'], ['difference', 'Difference']]} onChange={(blend) => put({ blend })} />
        <Pick label="Show only inside" wide value={l.mask?.row ?? ''} options={[['', 'No mask'], ...rowsOf(project).filter((r) => r !== l.row).reverse().map((r): [string, string] => [r, project.layers.find((x) => x.row === r)!.name])]} onChange={(row) => put({ mask: row ? { row, invert: l.mask?.invert ?? false } : null })} />
        {l.mask && <><Check label="Outside instead" value={l.mask.invert} onChange={(invert) => put({ mask: { ...l.mask!, invert } })} /><p className="note wide">The mask layer is not drawn itself. It can move and change like any other.</p></>}
      </Section>
      <Section title="Timing">
        <Num label="Start (s)" value={l.start} step={0.05} min={0} max={l.end - 0.05} onChange={(start) => only({ start })} />
        <Num label="End (s)" value={l.end} step={0.05} min={l.start + 0.05} onChange={(end) => only({ end })} />
        {project.tempo && <div className="row wide"><button type="button" title="Moves start and end of the selected layers to the nearest beats (Q)" onClick={snapToBeat}>Move to the beat</button></div>}
      </Section>
    </fieldset>
  )
}

function PaintProps({ value: f, onChange }: { value: Paint | null; onChange: (v: Paint | null) => void }) {
  return <>
    <div className="wide"><Seg label="Fill" value={!f ? 'none' : f.color2 ? 'gradient' : 'solid'} options={[['solid', 'Solid'], ['gradient', 'Gradient'], ['none', 'No fill']]}
      onChange={(m) => onChange(m === 'none' ? null : { color: f?.color ?? '#ffffff', angle: f?.angle ?? 90, color2: m === 'gradient' ? f?.color2 ?? '#7ab8a3' : null })} /></div>
    {f && <Color label="Fill color" value={f.color} onChange={(color) => onChange({ ...f, color })} />}
    {f?.color2 && <><Color label="Second color" value={f.color2} onChange={(color2) => onChange({ ...f, color2 })} /><Num label="Angle (°)" value={f.angle} step={5} onChange={(angle) => onChange({ ...f, angle })} /></>}
  </>
}

/** Changes the alignment and shifts the layer so that the text stays where it is. */
function realign(l: TextLayer, align: TextLayer['align']): TextLayer {
  const next = { ...l, align }, d = (layerBox(l).x - layerBox(next).x) * l.props.scale, a = (l.props.rotation * Math.PI) / 180
  const move = (p: 'x' | 'y', by: number) => {
    next.props = { ...next.props, [p]: Math.round(next.props[p] + by) }
    if (next.tracks[p]) next.tracks = { ...next.tracks, [p]: next.tracks[p]!.map((k) => ({ ...k, v: Math.round(k.v + by) })) }
  }
  move('x', d * Math.cos(a))
  move('y', d * Math.sin(a))
  return next
}

function TextProps({ l, put, only, project }: { l: TextLayer; put: (o: object, t?: string) => void; only: (o: object, t?: string) => void; project: Project }) {
  return (
    <Section title="Text">
      <textarea id="layer-text" className="wide" aria-label="Text" rows={3} value={l.text} style={{ textAlign: l.align }} onChange={(e) => only({ text: e.target.value }, 't')} />
      <FontPicker value={l.font} onChange={(font) => put({ font })} />
      <Num label="Size" value={l.size} min={1} max={4000} onChange={(size) => put({ size })} extra={<button type="button" className="fit" title="Make the text as large as the canvas allows" onPointerDown={(e) => e.stopPropagation()} onClick={() => updateLayers(get().selected, (x) => (x.type === 'text' ? fitText(project, x) : x))}>Fit</button>} />
      <Pick label="Weight" value={String(l.weight)} options={[['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']]} onChange={(v) => put({ weight: Number(v) })} />
      <Num label="Line height" value={l.lineHeight} step={0.05} min={0.3} max={5} onChange={(lineHeight) => put({ lineHeight })} />
      <Check label="Italic" value={l.italic} onChange={(italic) => put({ italic })} />
      <div className="wide spread"><Seg label="Alignment" value={l.align} options={[['left', 'Left', 'left'], ['center', 'Center', 'center'], ['right', 'Right', 'right']]} onChange={(align) => updateLayers(get().selected, (x) => (x.type === 'text' ? realign(x, align) : x))} /></div>
      <Check label="Accent words" value={l.accent !== null} onChange={(v) => put({ accent: v ? '#ffd23f' : null })} />
      <Pick label="Letters" value={l.letters} options={[['as', 'As typed'], ['upper', 'ALL CAPS'], ['lower', 'all small']]} onChange={(letters) => put({ letters })} />
      {l.accent !== null && <><Color label="Accent color" value={l.accent} onChange={(accent) => put({ accent })} /><p className="note wide">Put *asterisks* around the words to color.</p></>}
      <Check label="Counting number" value={!!l.counter} onChange={(v) => only(v ? { counter: { ...COUNTER }, ...(l.text.includes('{n}') ? {} : { text: '{n}' }) } : { counter: null })} />
      {l.counter && <CounterProps c={l.counter} set={(o) => put({ counter: { ...l.counter!, ...o } }, Object.keys(o)[0])} />}
    </Section>
  )
}

function CounterProps({ c, set }: { c: Counter; set: (o: Partial<Counter>) => void }) {
  return <>
    <p className="note wide">{'{n}'} in the text is replaced by the number.</p>
    <Num label="From" value={c.from} onChange={(from) => set({ from })} /><Num label="To" value={c.to} onChange={(to) => set({ to })} />
    <Num label="Count for (s)" value={c.duration} step={0.05} min={0.01} onChange={(duration) => set({ duration })} /><Num label="Count after (s)" value={c.delay} step={0.05} onChange={(delay) => set({ delay })} />
    <Num label="Decimals" value={c.decimals} min={0} max={6} onChange={(v) => set({ decimals: Math.round(v) })} />
    <Pick label="Format" value={c.format} options={[['comma', '1,234'], ['plain', '1234'], ['clock', 'Clock 1:05']]} onChange={(v) => set({ format: v as Counter['format'] })} />
    <details className="wide more"><summary>Easing of the number</summary><div className="grid"><Ease value={c.ease} onChange={(ease) => set({ ease })} /></div></details>
  </>
}

function MarkProps({ l, put }: { l: TextLayer; put: (o: object, t?: string) => void }) {
  const m = l.mark, set = (o: Partial<Mark>) => put({ mark: { ...m!, ...o } }, Object.keys(o)[0]), flat = m?.kind === 'underline' || m?.kind === 'strike'
  return (
    <Section title="Marker" open={!!m}>
      <Pick label="Kind" wide value={m?.kind ?? ''} options={[['', 'None'], ['highlight', 'Highlighter'], ['box', 'Label box'], ['underline', 'Underline'], ['strike', 'Strike through'], ['circle', 'Circled']]}
        onChange={(v) => put({ mark: v ? makeMark(v as Mark['kind'], l.size, m ? { grow: m.grow, delay: m.delay, words: m.words, color: m.color } : { color: markColor(v as Mark['kind'], l) }) : null })} />
      {m && <>
        <Color label="Marker color" value={m.color} onChange={(color) => set({ color })} />
        <Num label={m.kind === 'highlight' || m.kind === 'box' ? 'Height' : 'Thickness'} value={m.size} step={0.01} min={0.005} max={5} onChange={(size) => set({ size })} />
        <Num label="Padding" value={m.pad} onChange={(pad) => set({ pad })} />
        {m.kind !== 'circle' && !flat && <Num label="Marker corners" value={m.radius} min={0} onChange={(radius) => set({ radius })} />}
        <Num label="Draw for (s)" value={m.grow} step={0.05} min={0} onChange={(grow) => set({ grow })} /><Num label="Draw after (s)" value={m.delay} step={0.05} onChange={(delay) => set({ delay })} />
        <Check label="Only the accent words" value={m.words} onChange={(words) => put({ mark: { ...m, words }, ...(words && l.accent === null ? { accent: l.fill?.color ?? '#ffd23f' } : {}) })} />
        {m.words && <p className="note wide">Put *asterisks* around the words to mark.</p>}
        {l.path && <p className="note wide">Markers are drawn on straight text only.</p>}
      </>}
    </Section>
  )
}

function EffectProps({ l, put, strength }: { l: Layer; put: (o: object, t?: string) => void; strength: ReactNode }) {
  const u = unitOf(l), { depth: d, split: s, copies: c } = l, can = (id: string) => canHave(EFFECTS.find((e) => e.id === id)!, l)
  const setD = (o: Partial<Depth>) => put({ depth: { ...d!, ...o } }, 'd' + Object.keys(o)[0]), setS = (o: Partial<Split>) => put({ split: { ...s!, ...o } }, 's' + Object.keys(o)[0]), setC = (o: Partial<Copies>) => put({ copies: { ...c!, ...o } }, 'c' + Object.keys(o)[0])
  return (
    <Section title="Effects" open={!!(d || s || c || l.choppy)}>
      {can('block') && <Check label="3D depth" value={!!d} onChange={(v) => put({ depth: v ? makeDepth(u) : null })} />}
      {d && can('block') && <><Color label="Depth color" value={d.color} onChange={(color) => setD({ color })} /><Num label="Depth length" value={d.size} min={0} max={5000} onChange={(size) => setD({ size })} /><Num label="Depth angle (°)" value={d.angle} step={5} onChange={(angle) => setD({ angle })} /></>}
      {can('split') && <Check label="Color split" value={!!s} onChange={(v) => put({ split: v ? makeSplit(u) : null })} />}
      {s && can('split') && <><Num label="Split width" value={s.size} step={0.5} onChange={(size) => setS({ size })} /><Num label="Split angle (°)" value={s.angle} step={5} onChange={(angle) => setS({ angle })} /><Color label="Left color" value={s.a} onChange={(a) => setS({ a })} /><Color label="Right color" value={s.b} onChange={(b) => setS({ b })} /><Num label="Jumps" value={s.jitter} step={0.05} min={0} max={5} onChange={(jitter) => setS({ jitter })} /></>}
      <Check label="Copies" value={!!c} onChange={(v) => put({ copies: v ? makeCopies(u) : null })} />
      {c && <>
        <Num label="Count" value={c.count} min={1} max={100} onChange={(v) => setC({ count: Math.round(v) })} /><Num label="Each later by (s)" value={c.delay} step={0.01} min={0} max={5} onChange={(delay) => setC({ delay })} />
        <Num label="Copy shift X" value={c.x} onChange={(x) => setC({ x })} /><Num label="Copy shift Y" value={c.y} onChange={(y) => setC({ y })} />
        <Num label="Copy turn (°)" value={c.rotation} onChange={(rotation) => setC({ rotation })} /><Num label="Distance to center" value={c.radius} onChange={(radius) => setC({ radius })} />
        <Num label="Copy scale" value={c.scale} step={0.01} min={0.05} max={5} onChange={(scale) => setC({ scale })} /><Num label="Copy fade" value={c.fade} step={0.01} min={0} max={1} onChange={(fade) => setC({ fade })} />
        {l.type !== 'image' && <><Check label="Only outlines" value={c.outline} onChange={(outline) => setC({ outline })} /><Check label="Change color" value={c.color !== null} onChange={(v) => setC({ color: v ? '#e8432e' : null })} />{c.color !== null && <Color label="Last color" value={c.color} onChange={(color) => setC({ color })} />}</>}
      </>}
      {(d || s || c) && strength}
      <Num label="Stop motion (steps/s)" value={l.choppy} min={0} max={60} onChange={(choppy) => put({ choppy })} />
    </Section>
  )
}

function Motion({ phase, title, l, put }: { phase: 'in' | 'out'; title: string; l: Layer; put: (o: object, t?: string) => void }) {
  const s = l[phase], set = (o: Partial<AnimSpec>) => put({ [phase]: { ...s!, ...o } }, Object.keys(o)[0])
  const from = (o: Partial<FromState>) => put({ [phase]: { ...s!, from: { ...s!.from!, ...o } } }, 'f' + Object.keys(o)[0])
  return (
    <Section title={title} extra={s && <button type="button" className="link" onClick={() => seek(phase === 'in' ? l.start : Math.max(l.start, l.end - s.duration - 0.6))}>Go to</button>}>
      <Pick label="Motion" wide value={s?.preset ?? ''} options={[['', 'None'], ['custom', 'Custom (set every value)'], ...IN_OUT.map((p): [string, string] => [p.id, p.name])]} onChange={(v) => { setPresetTab(phase); put({ [phase]: v ? makeAnim(v) : null }) }} />
      {s && <>
        {s.from && <>
          <p className="note wide">{phase === 'in' ? 'Each unit starts with these values.' : 'Each unit ends with these values.'}</p>
          <Num label="Shift X" value={s.from.x} onChange={(x) => from({ x })} /><Num label="Shift Y" value={s.from.y} onChange={(y) => from({ y })} />
          <Num label="Scale" value={s.from.scale} step={0.05} onChange={(scale) => from({ scale })} /><Num label="Rotation (°)" value={s.from.rotation} onChange={(rotation) => from({ rotation })} />
          <Num label="Opacity" value={s.from.opacity} step={0.05} min={0} max={1} onChange={(opacity) => from({ opacity })} /><Num label="Blur" value={s.from.blur} step={0.5} min={0} max={200} onChange={(blur) => from({ blur })} />
          <Check label="Hide outside the line" value={s.from.clip} onChange={(clip) => from({ clip })} />
        </>}
        <Num label="Time per unit (s)" value={s.duration} step={0.05} min={0.01} max={30} onChange={(duration) => set({ duration })} />
        {l.type === 'text' && <>
          <Num label="Delay between (s)" value={s.stagger} step={0.01} min={0} max={10} onChange={(stagger) => set({ stagger })} />
          <Pick label="Move by" value={s.unit} options={UNITS} onChange={(v) => set({ unit: v as AnimSpec['unit'] })} />
          <Pick label="Order" value={s.order} options={[['forward', 'First to last'], ['reverse', 'Last to first'], ['center', 'From center'], ['random', 'Random']]} onChange={(v) => set({ order: v as AnimSpec['order'] })} />
        </>}
        {l.type === 'text' && tempoOf(l) && <div className="row wide"><button type="button" title="The next unit starts one step of the beat later" onClick={() => set({ stagger: Number(stepLength(tempoOf(l)!).toFixed(4)) })}>One per step</button><button type="button" title="Each unit takes one beat" onClick={() => set({ duration: Number(beatLength(tempoOf(l)!).toFixed(4)) })}>One beat long</button></div>}
        <Num label="Strength" value={s.amount} step={0.05} min={-5} max={10} onChange={(amount) => set({ amount })} />
        <Ease value={s.ease} onChange={(ease) => set({ ease })} />
      </>}
    </Section>
  )
}

function LoopProps({ l, put }: { l: Layer; put: (o: object, t?: string) => void }) {
  const s = l.loop, set = (o: object) => put({ loop: { ...s!, ...o } }, Object.keys(o)[0])
  return (
    <Section title="Loop" open={!!s}>
      <Pick label="Motion" wide value={s?.preset ?? ''} options={[['', 'None'], ...LOOPS.map((p): [string, string] => [p.id, p.name])]} onChange={(v) => { setPresetTab('loop'); put({ loop: v ? makeLoop(v) : null }) }} />
      {s && <>
        <Num label="Speed" value={s.speed} step={0.05} min={0} max={60} onChange={(speed) => set({ speed })} />
        {tempoOf(l) && s.preset !== 'karaoke' && <div className="row wide"><span>Once per</span>{([['step', stepLength], ['beat', beatLength], ['bar', barLength]] as const).map(([name, f]) => <button type="button" key={name} onClick={() => set({ speed: Number((1 / f(tempoOf(l)!)).toFixed(4)) })}>{name}</button>)}</div>}
        {s.preset === 'karaoke' ? <Color label="Sung color" value={s.color} onChange={(color) => set({ color })} /> : <Num label="Amount" value={s.amount} step={0.05} min={0} max={10} onChange={(amount) => set({ amount })} />}
        {l.type === 'text' && <><Pick label="Move by" value={s.unit} options={UNITS} onChange={(unit) => set({ unit })} />{s.preset !== 'karaoke' && <Num label="Offset per unit" value={s.stagger} step={0.01} onChange={(stagger) => set({ stagger })} />}</>}
      </>}
    </Section>
  )
}
