import type { MouseEvent, ReactNode } from 'react'
import { beatFromMusic, changeBeatHere, openBeat, openTab, pickAudio, setBeat, snapToBeat, tapBeat, saveStyle, useUi, say, setGroup, openDialog, setPresetTab, addMotion, editParts, getTool, pickLetters } from '../actions'
import { desktop } from '../desktop'
import { curveOf, makePath } from '../engine/curve'
import { keepBits, lettersOf, makeBit, resetBits, withBits } from '../engine/bits'
import { hasInk, isPicture, cutLeft, cutRight } from '../engine/clip'
import { mixColor } from '../engine/color'
import { readPath } from '../engine/paths'
import { keyAt, propAt, toggleKey, withProp, type Animated } from '../engine/keyframes'
import { IN_OUT, LOOPS, makeAnim, makeLoop } from '../engine/presets'
import { alignLayer, closeCircle, fitText, followDrawing, type AlignTo } from '../engine/layers'
import { canHave, EFFECTS, makeCopies, makeDepth, makeMark, makeSplit, markColor, unitOf } from '../engine/effects'
import { PATTERN } from '../engine/look'
import { rand } from '../engine/presets'
import { barLength, beatLength, editPart, firstBars, isHit, partAt, removePart, RHYTHMS, spread, stepLength, stepsOf, timeOfBar } from '../engine/tempo'
import { COUNTER } from '../engine/text'
import { layerBox, layoutOf } from '../engine/render'
import type { AnimProp, AnimSpec, Bit, Copies, Counter, Depth, Extra, FromState, GradientKind, Layer, Look, LoopSpec, Mark, Paint, Pattern, Project, ShapeLayer, Split, Stop, Tempo, TempoPart, TextLayer, TextPath } from '../engine/types'
import { seek, usePlayer } from '../player'
import { CAMERA, get, PROJECT, rowsOf, update, updateAnimated, updateLayers, useStore } from '../store'
import { CameraPane } from './CameraPane'
import { ClipProps, PictureProps } from './ClipProps'
import { CodePane, CodeSection } from './CodePane'
import { Ease } from './Curve'
import { Check, Color, Diamond, GroupContext, KeyContext, Num, Pick, Section, Seg, type Keying } from './fields'
import { FontPicker } from './FontPicker'
import { openMenu } from './ContextMenu'
import { Icon } from './icons'
import { GROUPS } from '../find'
import { didStep } from '../steps'
import { BLENDS, propMenu } from './menus'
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
      <span className="grow" /><button type="button" className="finder" title="Find a setting (Ctrl+F)" aria-label="Find a setting" onClick={() => openDialog('find')}><Icon name="search" /></button>
    </div>
    {tab === 'code' ? <CodePane key={layer?.id} layer={layer} /> : <div className="props">{selected[0] === CAMERA ? <CameraPane /> : layer ? <LayerProps key={layer.id} layer={layer} count={selected.length} project={project} /> : <ProjectProps p={project} />}</div>}
  </>
}

function ProjectProps({ p }: { p: Project }) {
  const set = (o: Partial<Project>, tag = '') => update((q) => ({ ...q, ...o }), tag)
  const size = `${p.width}x${p.height}`, bg = p.background, setBg = (o: Partial<Project['background']>) => set({ background: { ...bg, ...o } }, 'bg')
  const q = bg.pattern, setP = (o: Partial<Pattern>) => setBg({ pattern: { ...q!, ...o } }), look = (o: Partial<Look>) => set({ look: { ...p.look, ...o } }, 'look')
  const time = usePlayer((s) => s.time), own = { ...p, props: {} } as unknown as Animated<string>
  const keying: Keying = {
    value: (k) => propAt(own, k, time), state: (k) => ({ on: !!p.tracks[k]?.length, here: !!keyAt(own, k, time) }),
    set: (k, v) => updateAnimated(PROJECT, (o) => withProp<string, Animated<string>>(o, k, time, v), 'c' + k), toggle: (k) => updateAnimated(PROJECT, (o) => toggleKey<string, Animated<string>>(o, k, time)),
    menu: (e, k, label) => openMenu(e, ...propMenu(PROJECT, k, label, time, [])),
  }
  const a = p.audio, setA = (o: object) => a && set({ audio: { ...a, ...o } }, 'audio' + Object.keys(o))
  return (
    <KeyContext.Provider value={keying}>
      <KeyEditor id={PROJECT} length={p.duration} />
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
        {bg.type !== 'transparent' && <Color label="Color" k="background.color" value={bg.color} onChange={(color) => setBg({ color })} />}
        {bg.type === 'gradient' && <GradientProps path="background" value={bg} onChange={setBg} />}
        {bg.type === 'transparent' && <p className="note wide">Kept in PNG and WebM{desktop ? ', ProRes' : ''}. MP4 and GIF use black.</p>}
        <Pick label="Moving pattern" wide value={q?.kind ?? ''} options={[['', 'None'], ['dots', 'Dots'], ['grid', 'Grid'], ['stripes', 'Stripes'], ['checker', 'Checkerboard'], ['rays', 'Rays'], ['glow', 'Soft lights']]} onChange={(v) => setBg({ pattern: v ? { ...(q ?? PATTERN), kind: v as Pattern['kind'] } : null })} />
        {q && <>
          <Color k="background.pattern.color" label="Pattern color" value={q.color} onChange={(color) => setP({ color })} /><Num k="background.pattern.opacity" label="Pattern opacity" value={q.opacity} step={0.02} min={0} max={1} onChange={(opacity) => setP({ opacity })} />
          <Num k="background.pattern.size" label="Pattern size" value={q.size} min={8} max={2000} onChange={(size) => setP({ size })} /><Num label="Pattern speed" value={q.speed} step={5} min={-2000} max={2000} onChange={(speed) => setP({ speed })} /><Num k="background.pattern.angle" label="Pattern angle (°)" value={q.angle} step={5} onChange={(angle) => setP({ angle })} />
        </>}
      </Section>
      <BeatProps tempo={p.tempo} audio={!!a} />
      <Section title="Finish">
        <Num k="look.grain" label="Film grain" value={p.look.grain} step={0.02} min={0} max={1} onChange={(grain) => look({ grain })} />
        <Num k="look.vignette" label="Dark corners" value={p.look.vignette} step={0.02} min={0} max={1} onChange={(vignette) => look({ vignette })} />
        <Num k="look.scanlines" label="Scan lines" value={p.look.scanlines} step={0.02} min={0} max={1} onChange={(scanlines) => look({ scanlines })} />
      </Section>
      <Section title="Music">
        {a ? <>
          <p className="note wide">{p.assets[a.asset]?.name}</p>
          <Num label="Starts at (s)" value={a.start} step={0.05} min={0} onChange={(start) => setA({ start })} />
          <Num label="Skip intro (s)" value={a.trim} step={0.1} min={0} onChange={(trim) => setA({ trim })} />
          <Num label="Volume" value={a.volume} step={0.05} min={0} max={2} onChange={(volume) => setA({ volume })} />
          <Num label="Fade out (s)" value={a.fadeOut} step={0.1} min={0} onChange={(fadeOut) => setA({ fadeOut })} />
          <div className="row wide"><button type="button" onClick={() => void pickAudio()}>Replace</button><button type="button" onClick={() => set({ audio: null })}>Remove</button></div>
        </> : <div className="row wide" data-f="Add music"><button type="button" onClick={() => void pickAudio()}>Add music</button></div>}
      </Section>
    </KeyContext.Provider>
  )
}

const DIVS: [string, string][] = [['0', 'Bars only'], ['1', 'Beats'], ['2', '2 per beat'], ['3', '3 per beat (triplets)'], ['4', '4 per beat'], ['5', '5 per beat'], ['6', '6 per beat'], ['7', '7 per beat'], ['8', '8 per beat']]
function BeatProps({ tempo, audio }: { tempo: Tempo | null; audio: boolean }) {
  const want = useUi().beat
  if (!tempo) return <div id="beat"><Section title="Beat"><p className="note wide">Enter a tempo and a time signature, and everything snaps to it.</p><div className="row wide" data-f="Set the beat"><button type="button" onClick={() => openBeat()}>Set the beat</button>{audio && <button type="button" onClick={beatFromMusic}>From the music</button>}</div></Section></div>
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
  const selected = useStore((s) => s.selected), group = useUi().group
  // An edit reaches every selected layer of the same type, so a whole lyric row can be restyled at once.
  const put = (o: object, tag = '') => updateLayers(selected, (x) => (x.type === l.type ? ({ ...x, ...o } as Layer) : x), tag + Object.keys(o))
  const only = (o: object, tag = '') => updateLayers([l.id], (x) => ({ ...x, ...o }) as Layer, tag + Object.keys(o))
  const prop = (name: AnimProp, label: string, step: number, min?: number, max?: number) => (
    <Num key={name} label={label} step={step} min={min} max={max} value={propAt(l, name, t)} onMenu={(e) => openMenu(e, ...propMenu(l.id, name, label, t, selected))}
      onChange={(v) => updateLayers(selected, (x) => withProp(x, name, Math.min(x.end, Math.max(x.start, time)) - x.start, v), 'p' + name)}
      extra={<button type="button" className={`kf${l.tracks[name] ? ' on' : ''}${keyAt(l, name, t) ? ' here' : ''}`} title={keyAt(l, name, t) ? 'Remove this keyframe' : 'Add a keyframe at the playhead'} aria-label={`Keyframe for ${label}`}
        onPointerDown={(e) => e.stopPropagation()} onClick={() => updateLayers([l.id], (x) => toggleKey(x, name, t))}>◆</button>} />
  )
  const lt = (x: Layer) => Math.min(x.end, Math.max(x.start, time)) - x.start
  // Fields outside of the transform get keyframes by their path.
  const keying: Keying = {
    value: (k) => propAt(l, k, t), state: (k) => ({ on: !!l.tracks[k]?.length, here: !!keyAt(l, k, t) }),
    set: (k, v) => updateLayers(selected, (x) => (x.type === l.type && (x.id === l.id || readPath(x, k) !== undefined) ? withProp<string, Layer>(x, k, lt(x), v) : x), 'k' + k),
    toggle: (k) => updateLayers([l.id], (x) => toggleKey<string, Layer>(x, k, t)), menu: (e: MouseEvent, k, label) => openMenu(e, ...propMenu(l.id, k, label, t, selected)),
  }
  const curve = (o: Partial<TextPath>) => updateLayers(selected, (x) => (x.type === 'text' && x.path ? { ...x, path: { ...x.path, ...o } } : x), 'curve' + Object.keys(o))
  /** Keyframes that take the text around the circle once, or from before the start of the curve to behind its end. */
  const travel = () => {
    updateLayers(selected, (x) => {
      if (x.type !== 'text' || !x.path) return x
      const w = layoutOf(x).groups.layer[0].w, c = curveOf(x.path, x.props.bend, w, x.align), len = x.end - x.start
      const [a, b] = x.path.kind === 'circle' ? [0, 2 * Math.PI * x.path.radius * (x.path.inside ? -1 : 1)] : x.path.kind === 'free' || x.path.kind === 'drawn' ? [c.from - w / 2, c.to + w / 2] : [-w, w]
      return { ...x, tracks: { ...x.tracks, along: [{ t: 0, v: Math.round(a * 10) / 10, ease: 'linear' }, { t: len, v: Math.round(b * 10) / 10, ease: 'linear' }] } }
    })
    say('Two keyframes added to Along the curve. Press Space to watch.')
  }
  const mute = l.type === 'video' && l.soundOnly
  const drawings = project.layers.filter((x): x is ShapeLayer => x.type === 'shape' && x.shape === 'path')
  return (
    <KeyContext.Provider value={keying}><fieldset disabled={l.locked}>
      <div className="who"><input type="text" aria-label="Layer name" className="pname" value={l.name} onChange={(e) => only({ name: e.target.value }, 'n')} /><span>{count > 1 ? `${count} layers, edited together` : mute ? 'sound' : l.type}{l.locked ? ' · locked' : ''}</span></div>
      <KeyEditor id={l.id} length={l.end - l.start} />
      {!mute && <div className="aligns" role="group" aria-label="Align to the canvas">
        {ALIGN.map(([to, name]) => <button type="button" key={to} title={name} aria-label={name} onClick={() => updateLayers(selected, (x) => alignLayer(project, x, to))}><Icon name={`a${to}`} /></button>)}
        <span className="grow" />
        <button type="button" title="Keep this look and motion for other projects (Workspace)" onClick={saveStyle}>Save style</button>
      </div>}
      <div className="groups" role="group" aria-label="Show settings">{GROUPS.map(([id, name, note]) => <button type="button" key={id} title={note} aria-pressed={group === id} onClick={() => setGroup(id)}>{name}</button>)}</div>
      <GroupContext.Provider value={group}>
      {l.type === 'text' && <TextProps l={l} put={put} only={only} project={project} />}
      {l.type === 'text' && <LetterProps l={l} t={t} />}
      {l.type === 'text' && (
        <Section title="Curve">
          <Pick label="Follow" wide value={l.path?.kind ?? ''} options={[['', 'Straight line'], ['arc', 'Arc'], ['circle', 'Circle'], ['wave', 'Wave'], ['free', 'Free curve'], ...(l.path?.kind === 'drawn' || l.path?.nodes ? [['drawn', 'Drawing'] as [string, string]] : []), ...drawings.map((d): [string, string] => ['=' + d.id, `Drawing: ${d.name}`])]}
            onChange={(v) => v[0] === '=' ? updateLayers(selected, (x) => (x.type === 'text' ? followDrawing(x, drawings.find((d) => '=' + d.id === v)!) : x)) : updateLayers(selected, (x) => (x.type !== 'text' ? x : { ...x, path: v ? { ...(x.path ?? makePath('arc', x.size)), kind: v as TextPath['kind'] } : null }))} />
          {l.path && <>
            {l.path.kind === 'arc' && prop('bend', 'Bend (°)', 1, -720, 720)}
            {l.path.kind === 'circle' && <><Num k="path.radius" label="Radius" value={l.path.radius} min={1} max={20000} onChange={(radius) => curve({ radius })} /><Check label="Inside, along the bottom" value={l.path.inside} onChange={(inside) => curve({ inside })} /></>}
            {l.path.kind === 'wave' && <><Num k="path.height" label="Wave height" value={l.path.height} onChange={(height) => curve({ height })} /><Num k="path.length" label="Wave length" value={l.path.length} min={10} onChange={(length) => curve({ length })} /></>}
            {l.path.kind === 'free' && <p className="note wide">Drag the four yellow handles in the preview.</p>}
            {l.path.kind === 'drawn' && <p className="note wide">The text keeps its own copy of the line. Choose the drawing again after you change it. Hide the drawing if only the text should show.</p>}
            {prop('along', 'Along the curve', 1)}
            <Num k="path.lift" label="Lift" value={l.path.lift} onChange={(lift) => curve({ lift })} />
            <div className="row wide">{l.path.kind === 'circle' && <button type="button" title="Set the radius so that the text goes around exactly once" onClick={() => updateLayers(selected, (x) => (x.type === 'text' ? closeCircle(x) : x))}>Close the circle</button>}<button type="button" title="Adds two keyframes to Along the curve. Change them in the timeline." onClick={travel}>{l.path.kind === 'circle' ? 'Turn once around' : 'Run along the curve'}</button></div>
          </>}
        </Section>
      )}
      {l.type === 'shape' && (
        <Section title="Shape">
          <Pick label="Kind" value={l.shape} options={[['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'], ['star', 'Star'], ['polygon', 'Polygon'], ['line', 'Line'], ['arrow', 'Arrow'], ['bubble', 'Speech bubble'], ['heart', 'Heart'], ['cross', 'Plus'], ...(l.nodes.length ? [['path', 'Drawing'] as [string, string]] : [])]} onChange={(shape) => put({ shape })} />
          <Num k="w" label="Width" value={l.w} min={1} onChange={(w) => put({ w })} />
          {l.shape !== 'line' && <Num k="h" label="Height" value={l.h} min={1} onChange={(h) => put({ h })} />}
          {(l.shape === 'rect' || l.shape === 'bubble') && <Num k="radius" label="Corner radius" value={l.radius} min={0} onChange={(radius) => put({ radius })} />}
          {l.shape === 'path' && <Check label="Closed" value={l.closed} onChange={(closed) => put({ closed, ...(closed || l.strokeWidth ? {} : { strokeWidth: 8 }) })} />}
          <div className="row wide" data-f="Edit points"><button type="button" title="Move, bend, add and remove the points in the preview (E)" onClick={editParts}>Edit points</button></div>
          {(l.shape === 'star' || l.shape === 'polygon') && <Num label="Points" value={l.points} step={1} min={3} max={40} onChange={(v) => put({ points: Math.round(v) })} />}
        </Section>
      )}
      {l.type === 'text' && <MarkProps l={l} put={put} />}
      {isPicture(l) && <ClipProps l={l} put={put} />}
      {!mute && <>
      <Section title="Transform">
        {prop('x', 'X', 1)}{prop('y', 'Y', 1)}{prop('rotation', 'Rotation (°)', 1)}{prop('scale', 'Scale', 0.01, 0, 100)}{prop('opacity', 'Opacity', 0.01, 0, 1)}{prop('blur', 'Blur', 0.5, 0, 500)}{prop('z', 'Depth', 10)}{prop('skew', 'Slant (°)', 1, -80, 80)}{prop('sx', 'Stretch X', 0.01, -20, 20)}{prop('sy', 'Stretch Y', 0.01, -20, 20)}
        {l.type === 'text' && prop('tracking', 'Letter spacing', 0.5)}
        <Check label="Ignore the camera" value={l.pinned} onChange={(pinned) => put({ pinned })} />
      </Section>
      <Motion phase="in" title="In" l={l} put={put} />
      <LoopProps l={l} put={put} />
      <Motion phase="out" title="Out" l={l} put={put} />
      <MoreMotion l={l} put={put} />
      <CodeSection layer={l} />
      {isPicture(l) && <PictureProps l={l} put={put} mix={l.type === 'video' && prop('mix', 'Color blend', 0.01, 0, 1)} />}
      {hasInk(l) && (
        <Section title="Fill and outline">
          {!(l.type === 'shape' && l.shape === 'line') && <PaintProps value={l.fill} onChange={(fill) => put({ fill })} />}
          <Num k="strokeWidth" label="Outline width" value={l.strokeWidth} step={0.5} min={0} onChange={(strokeWidth) => put({ strokeWidth })} />
          <Color k="stroke" label="Outline color" value={l.stroke} onChange={(stroke) => put({ stroke })} />
          {prop('mix', 'Color blend', 0.01, 0, 1)}
          <Color k="tint" label="Blend to" value={l.tint} onChange={(tint) => put({ tint })} />
          {l.type === 'shape' && l.strokeWidth > 0 && <>
            {prop('trimStart', 'Line start', 0.01, 0, 1)}{prop('trimEnd', 'Line end', 0.01, 0, 1)}{l.shape !== 'line' && prop('trimShift', 'Line shift', 0.01)}
            <Check label="Round ends" value={l.round} onChange={(round) => put({ round })} />
            <Num k="dash" label="Dash" value={l.dash} min={0} onChange={(dash) => put({ dash })} />
            {l.dash > 0 && <><Num k="gap" label="Gap" value={l.gap} min={0} onChange={(gap) => put({ gap })} /><Num label="Dash speed" value={l.march} step={5} onChange={(march) => put({ march })} /></>}
            <div className="row wide" data-f="Draw the line"><button type="button" title="Adds two keyframes to Line end" onClick={() => updateLayers(selected, (x) => (x.type === 'shape' ? { ...x, tracks: { ...x.tracks, trimEnd: [{ t: 0, v: 0, ease: 'easeInOut' }, { t: Math.min(1.2, x.end - x.start), v: 1, ease: 'easeInOut' }] } } : x))}>Draw the line</button></div>
          </>}
        </Section>
      )}
      <EffectProps l={l} put={put} strength={prop('fx', 'Effect strength', 0.01, -10, 10)} />
      <Section title="Shadow, blend and mask" open={!!l.shadow || !!l.mask || l.blend !== 'source-over'}>
        <Check label="Shadow or glow" value={!!l.shadow} onChange={(v) => put({ shadow: v ? { color: '#000000', blur: 30, x: 0, y: 10 } : null })} />
        {l.shadow && <>
          <Color k="shadow.color" label="Color" value={l.shadow.color} onChange={(color) => put({ shadow: { ...l.shadow!, color } })} />
          <Num k="shadow.blur" label="Softness" value={l.shadow.blur} min={0} onChange={(blur) => put({ shadow: { ...l.shadow!, blur } })} />
          <Num k="shadow.x" label="Shift X" value={l.shadow.x} onChange={(x) => put({ shadow: { ...l.shadow!, x } })} />
          <Num k="shadow.y" label="Shift Y" value={l.shadow.y} onChange={(y) => put({ shadow: { ...l.shadow!, y } })} />
        </>}
        <Pick label="Blend" wide value={l.blend} options={BLENDS} onChange={(blend) => put({ blend })} />
        <Pick label="Show only inside" wide value={l.mask?.row ?? ''} options={[['', 'No mask'], ...rowsOf(project).filter((r) => r !== l.row).reverse().map((r): [string, string] => [r, project.layers.find((x) => x.row === r)!.name])]} onChange={(row) => put({ mask: row ? { row, invert: l.mask?.invert ?? false } : null })} />
        {l.mask && <><Check label="Outside instead" value={l.mask.invert} onChange={(invert) => put({ mask: { ...l.mask!, invert } })} /><p className="note wide">The mask layer is not drawn itself. It can move and change like any other.</p></>}
      </Section>
      </>}
      <Section title="Timing">
        <Num label="Start (s)" value={l.start} step={0.05} min={0} max={l.end - 0.05} onChange={(start) => updateLayers([l.id], (x) => (x.type === 'video' ? cutLeft(x, start) : { ...x, start }), 'start')} />
        <Num label="End (s)" value={l.end} step={0.05} min={l.start + 0.05} onChange={(end) => updateLayers([l.id], (x) => cutRight(x, end), 'end')} />
        {project.tempo && <div className="row wide"><button type="button" title="Moves start and end of the selected layers to the nearest beats (Q)" onClick={snapToBeat}>Move to the beat</button></div>}
      </Section>
      </GroupContext.Provider>
    </fieldset></KeyContext.Provider>
  )
}

function PaintProps({ value: f, onChange }: { value: Paint | null; onChange: (v: Paint | null) => void }) {
  return <>
    <div className="wide"><Seg label="Fill" value={!f ? 'none' : f.color2 ? 'gradient' : 'solid'} options={[['solid', 'Solid'], ['gradient', 'Gradient'], ['none', 'No fill']]}
      onChange={(m) => onChange(m === 'none' ? null : { color: f?.color ?? '#ffffff', angle: f?.angle ?? 90, color2: m === 'gradient' ? f?.color2 ?? '#7ab8a3' : null })} /></div>
    {f && <Color k="fill.color" label="Fill color" value={f.color} onChange={(color) => onChange({ ...f, color })} />}
    {f?.color2 && <GradientProps path="fill" value={{ ...f, color2: f.color2 }} onChange={(o) => onChange({ ...f, ...o })} />}
  </>
}

type Gradient = { color: string; color2: string; angle: number; mid?: Stop[]; kind?: GradientKind }
function GradientProps({ path, value: g, onChange }: { path: 'fill' | 'background'; value: Gradient; onChange: (o: Partial<Gradient>) => void }) {
  const mid = g.mid ?? [], kind = g.kind ?? 'linear', set = (i: number, o: Partial<Stop>) => onChange({ mid: mid.map((s, j) => (j === i ? { ...s, ...o } : s)) })
  const add = () => { const last = mid.at(-1), at = last ? (last.at + 1) / 2 : 0.5; onChange({ mid: [...mid, { at: Number(at.toFixed(3)), color: mixColor(last?.color ?? g.color, g.color2, 0.5) }] }) }
  return <>
    {mid.map((s, i) => <div className="stop wide" key={i}>
      <Color k={`${path}.mid.${i}.color`} label={`Color ${i + 2}`} value={s.color} onChange={(color) => set(i, { color })} /><Num k={`${path}.mid.${i}.at`} label="Place" value={s.at} step={0.01} min={0} max={1} onChange={(at) => set(i, { at })} />
      <button type="button" className="x" aria-label={`Remove color ${i + 2}`} title="Remove" onClick={() => onChange({ mid: mid.filter((_, j) => j !== i) })}>✕</button>
    </div>)}
    <Color k={`${path}.color2`} label={mid.length ? 'Last color' : 'Second color'} value={g.color2} onChange={(color2) => onChange({ color2 })} />
    {kind !== 'radial' && <Num k={`${path}.angle`} label="Angle (°)" value={g.angle} step={5} onChange={(angle) => onChange({ angle })} />}
    <Pick label="Gradient" value={kind} options={[['linear', 'Straight'], ['radial', 'From the center'], ['conic', 'Around the center']]} onChange={(v) => onChange({ kind: v === 'linear' ? undefined : v as GradientKind })} />
    <div className="row wide"><button type="button" disabled={mid.length > 14} onClick={add}>Add a color</button></div>
  </>
}

const BIT_FIELDS: [keyof Bit, string, number, number?, number?][] = [['x', 'Shift X', 1], ['y', 'Shift Y', 1], ['rotation', 'Turn (°)', 1], ['scale', 'Letter scale', 0.01, 0, 50], ['opacity', 'Letter opacity', 0.01, 0, 1]]
/** Values of single letters. Every field works on all picked ones. */
function LetterProps({ l, t }: { l: TextLayer; t: number }) {
  const { picked, tool } = useUi(), all = lettersOf(l), ids = tool === 'letters' ? picked.filter((i) => i < all.length) : [], i = ids[0], b = l.bits[i] ?? makeBit()
  const change = (fn: (x: TextLayer) => TextLayer, tag = '') => updateLayers([l.id], (x) => (x.type === 'text' ? fn(x) : x), tag)
  const each = (name: string, fn: (x: TextLayer, path: string) => TextLayer, tag = '') => change((x) => ids.reduce((y, n) => fn(y, `bits.${n}.${name}`), withBits(x, ids)), tag)
  const path = (name: string) => `bits.${i}.${name}`
  const uneven = () => change((x) => { const s = Math.random() * 1000, u = x.size; return withBits(x, ids.length ? ids : all.map((_, n) => n), (q, n) => ({ ...q, y: Math.round((rand(n, s) - 0.5) * u * 0.18), rotation: Math.round((rand(n, s + 1) - 0.5) * 24), scale: Number((0.88 + rand(n, s + 2) * 0.24).toFixed(2)) })) })
  const own = Object.keys(l.bits).length > 0
  return (
    <Section title="Single letters" open={tool === 'letters' || own}>
      <div className="chars wide" data-f="Letters one by one" role="group" aria-label="Letters">{all.slice(0, 400).map((c, n) => <button type="button" key={n} aria-pressed={ids.includes(n)} className={l.bits[n] ? 'changed' : ''} onClick={(e) => pickLetters(e.shiftKey || e.ctrlKey || e.metaKey ? (ids.includes(n) ? ids.filter((q) => q !== n) : [...ids, n]) : [n])}>{c}</button>)}</div>
      {i === undefined ? <p className="note wide">Pick letters here or in the preview (E). Shift+click picks several.</p> : <>
        {BIT_FIELDS.map(([name, label, step, min, max]) => <Num key={name} label={label} step={step} min={min} max={max} value={l.bits[i] ? propAt(l, path(name), t) : b[name] as number} onChange={(v) => each(name, (x, k) => withProp<string, TextLayer>(x, k, t, v), 'bit' + name)}
          extra={<Diamond label={label} on={!!l.tracks[path(name)]?.length} here={!!keyAt(l, path(name), t)} onClick={() => { const here = !!keyAt(l, path(name), t); each(name, (x, k) => (!!keyAt(x, k, t) === here ? toggleKey<string, TextLayer>(x, k, t) : x)) }} />} />)}
        <Check label="Own color" value={b.color !== null} onChange={(v) => change((x) => withBits(x, ids, (q) => ({ ...q, color: v ? '#ffd23f' : null })))} />
        {b.color !== null && <Color k={path('color')} label="Letter color" value={b.color} onChange={(color) => change((x) => withBits(x, ids, (q) => ({ ...q, color })), 'bitcolor')} />}
        <Check label="Own font" value={b.font !== null} onChange={(v) => change((x) => withBits(x, ids, (q) => ({ ...q, font: v ? x.font : null })))} />
        {b.font !== null && <FontPicker value={b.font} onChange={(font) => change((x) => withBits(x, ids, (q) => ({ ...q, font })))} />}
      </>}
      <div className="row wide">
        <button type="button" onClick={() => pickLetters(all.map((_, n) => n))}>Pick all</button><button type="button" title="Turns, moves and sizes the letters a little by chance" onClick={uneven}>Uneven</button>
        {own && <button type="button" onClick={() => change((x) => resetBits(x, ids.length ? ids : all.map((_, n) => n)))}>{ids.length ? 'Reset picked' : 'Reset all'}</button>}
      </div>
    </Section>
  )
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
      <textarea id="layer-text" data-f="Text" className="wide" aria-label="Text" rows={3} value={l.text} style={{ textAlign: l.align }} onChange={(e) => { const text = e.target.value; didStep('words'); if (getTool() === 'letters') pickLetters([]); updateLayers([l.id], (x) => (x.type === 'text' ? keepBits(x, { ...x, text }) : x), 'ttext') }} />
      <FontPicker value={l.font} onChange={(font) => put({ font })} />
      <Num k="size" label="Size" value={l.size} min={1} max={4000} onChange={(size) => put({ size })} extra={<button type="button" className="fit" title="Make the text as large as the canvas allows" onPointerDown={(e) => e.stopPropagation()} onClick={() => updateLayers(get().selected, (x) => (x.type === 'text' ? fitText(project, x) : x))}>Fit</button>} />
      <Pick label="Weight" value={String(l.weight)} options={[['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']]} onChange={(v) => put({ weight: Number(v) })} />
      <Num k="lineHeight" label="Line height" value={l.lineHeight} step={0.05} min={0.3} max={5} onChange={(lineHeight) => put({ lineHeight })} />
      <Check label="Italic" value={l.italic} onChange={(italic) => put({ italic })} />
      <div className="wide spread"><Seg label="Alignment" value={l.align} options={[['left', 'Left', 'left'], ['center', 'Center', 'center'], ['right', 'Right', 'right']]} onChange={(align) => updateLayers(get().selected, (x) => (x.type === 'text' ? realign(x, align) : x))} /></div>
      <Check label="Accent words" value={l.accent !== null} onChange={(v) => updateLayers(get().selected, (x) => (x.type === 'text' ? keepBits(x, { ...x, accent: v ? '#ffd23f' : null }) : x))} />
      <Pick label="Letters" value={l.letters} options={[['as', 'As typed'], ['upper', 'ALL CAPS'], ['lower', 'all small']]} onChange={(letters) => put({ letters })} />
      {l.accent !== null && <><Color k="accent" label="Accent color" value={l.accent} onChange={(accent) => put({ accent })} /><p className="note wide">Put *asterisks* around the words to color.</p></>}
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
        <Color k="mark.color" label="Marker color" value={m.color} onChange={(color) => set({ color })} />
        <Num k="mark.size" label={m.kind === 'highlight' || m.kind === 'box' ? 'Height' : 'Thickness'} value={m.size} step={0.01} min={0.005} max={5} onChange={(size) => set({ size })} />
        <Num k="mark.pad" label="Padding" value={m.pad} onChange={(pad) => set({ pad })} />
        {m.kind !== 'circle' && !flat && <Num k="mark.radius" label="Marker corners" value={m.radius} min={0} onChange={(radius) => set({ radius })} />}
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
      {d && can('block') && <><Color k="depth.color" label="Depth color" value={d.color} onChange={(color) => setD({ color })} /><Num k="depth.size" label="Depth length" value={d.size} min={0} max={5000} onChange={(size) => setD({ size })} /><Num k="depth.angle" label="Depth angle (°)" value={d.angle} step={5} onChange={(angle) => setD({ angle })} /></>}
      {can('split') && <Check label="Color split" value={!!s} onChange={(v) => put({ split: v ? makeSplit(u) : null })} />}
      {s && can('split') && <><Num k="split.size" label="Split width" value={s.size} step={0.5} onChange={(size) => setS({ size })} /><Num k="split.angle" label="Split angle (°)" value={s.angle} step={5} onChange={(angle) => setS({ angle })} /><Color k="split.a" label="Left color" value={s.a} onChange={(a) => setS({ a })} /><Color k="split.b" label="Right color" value={s.b} onChange={(b) => setS({ b })} /><Num label="Jumps" value={s.jitter} step={0.05} min={0} max={5} onChange={(jitter) => setS({ jitter })} /></>}
      <Check label="Copies" value={!!c} onChange={(v) => put({ copies: v ? makeCopies(u) : null })} />
      {c && <>
        <Num k="copies.count" label="Count" value={c.count} min={1} max={100} onChange={(v) => setC({ count: Math.round(v) })} /><Num k="copies.delay" label="Each later by (s)" value={c.delay} step={0.01} min={0} max={5} onChange={(delay) => setC({ delay })} />
        <Num k="copies.x" label="Copy shift X" value={c.x} onChange={(x) => setC({ x })} /><Num k="copies.y" label="Copy shift Y" value={c.y} onChange={(y) => setC({ y })} />
        <Num k="copies.rotation" label="Copy turn (°)" value={c.rotation} onChange={(rotation) => setC({ rotation })} /><Num k="copies.radius" label="Distance to center" value={c.radius} onChange={(radius) => setC({ radius })} />
        <Num k="copies.scale" label="Copy scale" value={c.scale} step={0.01} min={0.05} max={5} onChange={(scale) => setC({ scale })} /><Num k="copies.fade" label="Copy fade" value={c.fade} step={0.01} min={0} max={1} onChange={(fade) => setC({ fade })} />
        {hasInk(l) && <><Check label="Only outlines" value={c.outline} onChange={(outline) => setC({ outline })} /><Check label="Change color" value={c.color !== null} onChange={(v) => setC({ color: v ? '#e8432e' : null })} />{c.color !== null && <Color k="copies.color" label="Last color" value={c.color} onChange={(color) => setC({ color })} />}</>}
      </>}
      {(d || s || c) && strength}
      <Num label="Stop motion (steps/s)" value={l.choppy} min={0} max={60} onChange={(choppy) => put({ choppy })} />
    </Section>
  )
}

type Put = (o: object, t?: string) => void
function Motion({ phase, title, l, put }: { phase: 'in' | 'out'; title: string; l: Layer; put: Put }) {
  const s = l[phase]
  return (
    <Section title={title} extra={s && <button type="button" className="link" onClick={() => seek(phase === 'in' ? l.start : Math.max(l.start, l.end - s.duration - 0.6))}>Go to</button>}>
      <Pick label="Motion" wide value={s?.preset ?? ''} options={[['', 'None'], ...IN_OUT_LIST]} onChange={(v) => { setPresetTab(phase); put({ [phase]: v ? makeAnim(v) : null }) }} />
      {s && <MotionFields phase={phase} s={s} l={l} save={(spec, tag) => put({ [phase]: spec }, tag)} />}
    </Section>
  )
}
const IN_OUT_LIST: [string, string][] = [['custom', 'Custom (set every value)'], ...IN_OUT.map((p): [string, string] => [p.id, p.name])]

function MotionFields({ phase, s, l, save }: { phase: 'in' | 'out'; s: AnimSpec; l: Layer; save: (s: AnimSpec, tag: string) => void }) {
  const set = (o: Partial<AnimSpec>) => save({ ...s, ...o }, Object.keys(o)[0]), from = (o: Partial<FromState>) => save({ ...s, from: { ...s.from!, ...o } }, 'f' + Object.keys(o)[0])
  return <>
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
        <Num label={phase === 'in' ? 'Start after (s)' : 'End before (s)'} value={s.delay ?? 0} step={0.05} min={0} max={600} onChange={(delay) => set({ delay })} />
        <Num label="Strength" value={s.amount} step={0.05} min={-5} max={10} onChange={(amount) => set({ amount })} />
        <Ease value={s.ease} onChange={(ease) => set({ ease })} />
  </>
}

function LoopProps({ l, put }: { l: Layer; put: Put }) {
  const s = l.loop
  return (
    <Section title="Loop" open={!!s}>
      <Pick label="Motion" wide value={s?.preset ?? ''} options={[['', 'None'], ...LOOPS.map((p): [string, string] => [p.id, p.name])]} onChange={(v) => { setPresetTab('loop'); put({ loop: v ? makeLoop(v) : null }) }} />
      {s && <LoopFields s={s} l={l} save={(loop, tag) => put({ loop }, tag)} />}
    </Section>
  )
}
function LoopFields({ s, l, save }: { s: LoopSpec; l: Layer; save: (s: LoopSpec, tag: string) => void }) {
  const set = (o: object) => save({ ...s, ...o }, Object.keys(o)[0])
  return <>
        <Num label="Speed" value={s.speed} step={0.05} min={0} max={60} onChange={(speed) => set({ speed })} />
        {tempoOf(l) && s.preset !== 'karaoke' && <div className="row wide"><span>Once per</span>{([['step', stepLength], ['beat', beatLength], ['bar', barLength]] as const).map(([name, f]) => <button type="button" key={name} onClick={() => set({ speed: Number((1 / f(tempoOf(l)!)).toFixed(4)) })}>{name}</button>)}</div>}
        {s.preset === 'karaoke' ? <Color label="Sung color" value={s.color} onChange={(color) => set({ color })} /> : <Num label="Amount" value={s.amount} step={0.05} min={0} max={10} onChange={(amount) => set({ amount })} />}
        {l.type === 'text' && <><Pick label="Move by" value={s.unit} options={UNITS} onChange={(unit) => set({ unit })} />{s.preset !== 'karaoke' && <Num label="Offset per unit" value={s.stagger} step={0.01} onChange={(stagger) => set({ stagger })} />}</>}
  </>
}

/** Motions on top of in, loop and out. */
function MoreMotion({ l, put }: { l: Layer; put: Put }) {
  const list = l.more, at = (i: number, m: Extra | null, tag = '') => put({ more: list.flatMap((x, j) => (j === i ? m ?? [] : x)) }, `m${i}${tag}`), title = { in: 'In', loop: 'Loop', out: 'Out' }
  return (
    <Section title="More motions">
      {list.map((m, i) => (
        <div className="extra" key={i}>
          <h4><span>{title[m.phase]}</span><button type="button" className="link" onClick={() => at(i, null)}>Remove</button></h4>
          <div className="grid">
            {m.phase === 'loop' ? <>
              <Pick label="Motion" wide value={m.spec.preset} options={LOOPS.map((p) => [p.id, p.name])} onChange={(v) => at(i, { phase: 'loop', spec: makeLoop(v) })} />
              <LoopFields s={m.spec} l={l} save={(spec, tag) => at(i, { phase: 'loop', spec }, tag)} />
            </> : <>
              <Pick label="Motion" wide value={m.spec.preset} options={IN_OUT_LIST} onChange={(v) => at(i, { phase: m.phase, spec: makeAnim(v) } as Extra)} />
              <MotionFields phase={m.phase} s={m.spec} l={l} save={(spec, tag) => at(i, { phase: m.phase, spec } as Extra, tag)} />
            </>}
          </div>
        </div>
      ))}
      {!list.length && <p className="note wide">Put any number of motions on top of each other, for example a letter motion and a line motion. Shift+click on a preset does the same.</p>}
      <div className="row wide" data-f="Add a motion on top"><button type="button" onClick={() => addMotion('in', 'fade')}>+ In</button><button type="button" onClick={() => addMotion('loop', 'float')}>+ Loop</button><button type="button" onClick={() => addMotion('out', 'fade')}>+ Out</button></div>
    </Section>
  )
}
