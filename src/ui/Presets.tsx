import { memo, useEffect, useRef, useState } from 'react'
import { fail, addMotion, addText, applyCode, applyEffect, applyPreset, noEffects, keepCode, openTab, pickFont, pickWorkspace, removeFont, saveStyle, saveWorkspace, say, setPresetTab, openDialog, useUi } from '../actions'
import { canHave, EFFECTS, makeCopies } from '../engine/effects'
import { withStyle } from '../engine/layers'
import { IN_OUT, LOOPS, makeAnim, makeLoop } from '../engine/presets'
import { emptyProject, makeText, TEMPLATES } from '../engine/project'
import { renderFrame } from '../engine/render'
import { codeOf, EXAMPLES, NEW_CODE } from '../engine/script'
import type { Project, Unit } from '../engine/types'
import { images, loadFonts, mediaVersion, onMedia } from '../media'
import { pause, seek } from '../player'
import { library, saveLibrary, useLibrary, type SavedCode, type SavedStyle } from '../library'
import { get, pasteStyle, project, select, update, updateLayers, useStore } from '../store'
import { Seg } from './fields'
import { openMenu } from './ContextMenu'
import { desktop } from '../desktop'
import { replaceProject } from '../files'
import { Icon } from './icons'
import { score, WORDS } from '../find'
import { FirstSteps } from './FirstSteps'
import { presetMenu } from './menus'

/** A small live picture drawn by the real engine. It rests on a telling frame and plays while pointed at. */
const Thumb = memo(function Thumb({ make, rest, w, h }: { make: () => Project; rest: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [hot, setHot] = useState(false)
  const p = useRef<Project | null>(null)
  useEffect(() => {
    p.current ??= make()
    const proj = p.current, c = ref.current!, ctx = c.getContext('2d')!, k = Math.min(devicePixelRatio, 2)
    c.width = w * k
    c.height = h * k
    const px = Math.min(c.width / proj.width, c.height / proj.height)
    const draw = (t: number) => renderFrame(ctx, proj, t, px, images)
    let raf = 0
    if (!hot) {
      draw(rest)
      void loadFonts(proj)
      let v = mediaVersion()
      return onMedia(() => { if (v !== mediaVersion()) { v = mediaVersion(); draw(rest) } })
    }
    const t0 = performance.now()
    const tick = () => { draw(((performance.now() - t0) / 1000) % proj.duration); raf = requestAnimationFrame(tick) }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [hot, make, rest, w, h])
  return <canvas ref={ref} style={{ width: w, height: h }} onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} />
})

const TILE = { width: 260, height: 140, background: { type: 'transparent' as const, color: '#000000', color2: '#000000', angle: 0, pattern: null } }
const inTile = (id: string) => () => emptyProject({ ...TILE, duration: 1.8, layers: [makeText('Type', { size: 84, weight: 800, end: 1.8, fill: { color: '#e8eaee', color2: null, angle: 0 }, in: makeAnim(id) })] })
const outTile = (id: string) => () => emptyProject({ ...TILE, duration: 1.8, layers: [makeText('Type', { size: 84, weight: 800, end: 1.8, fill: { color: '#e8eaee', color2: null, angle: 0 }, out: makeAnim(id) })] })
const loopTile = (id: string) => () => emptyProject({ ...TILE, duration: 3, layers: [makeText('Type', { size: 84, weight: 800, end: 3, fill: { color: '#e8eaee', color2: null, angle: 0 }, loop: makeLoop(id) })] })
const REST: Record<string, number> = { type: 0.14, scatter: 0.12, blur: 0.25, rise: 0.14, fall: 0.14, left: 0.1, right: 0.1, wipe: 0.36, draw: 0.75, spread: 0.12, gather: 0.12, glitch: 0.3, scramble: 0.4, slam: 0.27, fade: 0.2, drop: 0.3 }
const TILES = {
  in: IN_OUT.map((p) => ({ id: p.id, name: p.name, make: inTile(p.id), rest: REST[p.id] ?? 0.2 })),
  out: IN_OUT.map((p) => ({ id: p.id, name: p.name, make: outTile(p.id), rest: 1.8 - (REST[p.id] ?? 0.2) })),
  loop: LOOPS.map((p) => ({ id: p.id, name: p.name, make: loopTile(p.id), rest: p.id === 'blink' ? 0.1 : 1.4 })),
}

const effectTile = (id: string) => () => {
  const l = makeText('Type', { size: 84, weight: 800, end: 2.4, fill: { color: '#e8eaee', color2: null, angle: 0 } }), e = EFFECTS.find((x) => x.id === id)!
  // Copies and stop motion only show while something moves.
  const spin = id === 'echo' || id === 'choppy' ? { tracks: { x: [{ t: 0, v: -50, ease: 'easeInOut' }, { t: 1.2, v: 50, ease: 'easeInOut' }, { t: 2.4, v: -50, ease: 'easeInOut' }] } } : {}
  const small = id === 'radial' ? { size: 30 } : id === 'stack' ? { size: 60, props: { ...l.props, y: -30 } } : {}, x = { ...l, ...small }
  const glow = id === 'neon' ? { fill: { color: '#6fd6ff', color2: null, angle: 0 } } : id === 'sticker' ? { fill: { color: '#e8432e', color2: null, angle: 0 } } : {}, y = { ...x, ...glow, ...spin }
  const made = { ...y, ...e.set(y, y.size) }
  return emptyProject({ ...TILE, duration: 2.4, layers: [id === 'radial' ? { ...made, copies: { ...makeCopies(30), count: 8, y: 0, rotation: 45, radius: 48, fade: 1 } } : id === 'long' ? { ...made, depth: { ...made.depth!, color: '#5b6476' } } : made] })
}
const EFFECT_TILES = EFFECTS.map((e) => ({ ...e, make: effectTile(e.id), rest: e.id === 'echo' ? 0.7 : e.id === 'glitch' ? 0.3 : 1.2 }))

const styleTile = (s: SavedStyle) => () => {
  const l = withStyle(makeText('Type', { end: 2 }), s.style)
  return emptyProject({ ...TILE, duration: 2, layers: [{ ...l, size: 84, strokeWidth: Math.min(l.strokeWidth, 4), shadow: null }] })
}
const styleTiles = new Map<string, () => Project>()
const tileOf = (s: SavedStyle) => { let f = styleTiles.get(s.id); if (!f) styleTiles.set(s.id, f = styleTile(s)); return f }

const codeTile = (c: { name: string; unit: Unit; source: string; values?: Record<string, number> }) => () => emptyProject({ ...TILE, duration: 3, layers: [{ ...makeText('Type', { size: 58, weight: 800, end: 3, props: { y: 24 }, fill: { color: '#e8eaee', color2: null, angle: 0 } }), code: codeOf(c) }] })
const CODE_TILES = EXAMPLES.map((e) => ({ ...e, make: codeTile(e) }))
/** A changed code needs a new picture, so its content is the key. */
const codeTiles = new Map<string, () => Project>()
const codeTileOf = (c: SavedCode) => { const k = JSON.stringify([c.source, c.unit, c.values]); let f = codeTiles.get(k); if (!f) codeTiles.set(k, f = codeTile(c)); return f }

const putStyle = (s: SavedStyle) => { if (!project().layers.some((l) => get().selected.includes(l.id))) addText(); pasteStyle(s.style) }
/** What the user keeps for every project: code, styles and fonts. */
export function WorkspacePane() {
  const lib = useLibrary(), any = useStore((s) => s.project.layers.some((l) => s.selected.includes(l.id))), code = useStore((s) => s.project.layers.find((l) => l.id === s.selected[0])?.code)
  const font = (name: string) => updateLayers(get().selected, (l) => (l.type === 'text' ? { ...l, font: name } : l))
  return (
    <div className="pbody">
      <p className="note">Yours, in every project. It stays in this browser.</p>
      <h4>Code</h4>
      <div className="row"><button type="button" onClick={() => { applyCode({ name: 'My motion', unit: 'char', source: NEW_CODE }); openTab('code') }}>New code</button><button type="button" disabled={!code} onClick={() => void keepCode()}>Add from selection</button></div>
      <div className="tiles">
        {lib.codes.map((c) => (
          <div className="mine" key={c.id} onContextMenu={(e) => openMenu(e, c.name, [{ name: 'Use', run: () => applyCode(c) }, { name: 'Delete', run: () => void saveLibrary({ codes: library().codes.filter((x) => x.id !== c.id) }) }])}>
            <button type="button" className="tile" aria-pressed={code?.source === c.source} onClick={() => applyCode(c)}><Thumb key={JSON.stringify([c.source, c.values])} make={codeTileOf(c)} rest={0.42} w={104} h={56} /><span>{c.name}</span></button>
            <button type="button" className="del" aria-label={`Delete code ${c.name}`} title="Delete" onClick={() => void saveLibrary({ codes: library().codes.filter((x) => x.id !== c.id) })}>✕</button>
          </div>
        ))}
      </div>
      <h4>Styles</h4>
      <div className="row"><button type="button" disabled={!any} onClick={saveStyle}>Add from selection</button></div>
      <div className="tiles">
        {lib.styles.map((s) => (
          <div className="mine" key={s.id} onContextMenu={(e) => openMenu(e, s.name, [{ name: 'Use', run: () => putStyle(s) }, { name: 'Delete', run: () => void saveLibrary({ styles: library().styles.filter((x) => x.id !== s.id) }) }])}>
            <button type="button" className="tile" onClick={() => putStyle(s)}><Thumb make={tileOf(s)} rest={1} w={104} h={56} /><span>{s.name}</span></button>
            <button type="button" className="del" aria-label={`Delete style ${s.name}`} title="Delete" onClick={() => void saveLibrary({ styles: library().styles.filter((x) => x.id !== s.id) })}>✕</button>
          </div>
        ))}
      </div>
      <h4>Fonts</h4>
      <div className="row"><button type="button" onClick={() => void pickFont()}><Icon name="upload" />Upload fonts</button></div>
      <div className="fonts">
        {lib.fonts.map((f) => (
          <div className="mine" key={f.id} onContextMenu={(e) => openMenu(e, f.name, [{ name: 'Use', off: !any, run: () => font(f.name) }, { name: 'Delete', run: () => removeFont(f.id) }])}>
            <button type="button" disabled={!any} title={any ? 'Use for the selected text' : 'Select a text layer to use this font'} style={{ fontFamily: `"${f.name}", sans-serif` }} onClick={() => font(f.name)}>{f.name}</button>
            <button type="button" className="del" aria-label={`Delete font ${f.name}`} title="Delete" onClick={() => removeFont(f.id)}>✕</button>
          </div>
        ))}
      </div>
      <h4>Move it</h4>
      <div className="row"><button type="button" onClick={saveWorkspace}><Icon name="download" />Save workspace</button><button type="button" onClick={() => void pickWorkspace()}><Icon name="upload" />Open</button></div>
      <p className="note">Takes everything above to another browser or the desktop program.</p>
    </div>
  )
}

export function PresetsPane() {
  const tab = useUi().presetTab
  const layer = useStore((s) => s.project.layers.find((l) => l.id === s.selected[0]))
  const active = tab === 'code' || tab === 'fx' ? undefined : layer?.[tab]?.preset
  const [find, setFind] = useState(''), q = find.trim(), fits = (name: string, note = '') => !q || score(q, name, WORDS[name], note) > 0
  const motions = (phase: 'in' | 'loop' | 'out') => TILES[phase].filter((t) => fits(t.name)).map((t) => (
    <button type="button" className="tile" key={phase + t.id} aria-pressed={layer?.[phase]?.preset === t.id} onClick={(e) => (e.shiftKey && layer ? addMotion(phase, t.id) : applyPreset(phase, t.id))} onContextMenu={(e) => openMenu(e, ...presetMenu(phase, t.id, t.name))}>
      <Thumb make={t.make} rest={t.rest} w={104} h={56} /><span>{t.name}</span>
    </button>
  ))
  const effects = () => EFFECT_TILES.filter((e) => fits(e.name, e.note)).map((e) => <button type="button" className="tile" key={e.id} title={e.note} disabled={!!layer && !canHave(e, layer)} aria-pressed={!!layer && e.on(layer)} onClick={() => applyEffect(e)}><Thumb make={e.make} rest={e.rest} w={104} h={56} /><span>{e.name}</span></button>)
  const codes = () => CODE_TILES.filter((c) => fits(c.name)).map((c) => <button type="button" className="tile" key={c.id} aria-pressed={layer?.code?.source === c.source} onClick={() => applyCode(c)}><Thumb make={c.make} rest={0.42} w={104} h={56} /><span>{c.name}</span></button>)
  const found = q ? ([['In', motions('in')], ['Loop', motions('loop')], ['Out', motions('out')], ['Effects', effects()], ['Code', codes()]] as const).filter(([, t]) => t.length) : []
  return (
    <div className="pbody">
      <FirstSteps />
      <label className="look4"><Icon name="search" /><input type="text" aria-label="Find a preset" placeholder="Find a preset" spellCheck={false} value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setFind(''); e.currentTarget.blur() } }} />{q && <button type="button" aria-label="Clear" onClick={() => setFind('')}>✕</button>}</label>
      {q ? <>
        {found.map(([name, tiles]) => <div key={name} className="found"><h4>{name}</h4><div className="tiles">{tiles}</div></div>)}
        {!found.length && <p className="note">No preset fits "{q}". <button type="button" className="link" onClick={() => openDialog('find')}>Search everything</button></p>}
      </> : <>
      <Seg label="Preset type" value={tab} onChange={setPresetTab} options={[['in', 'In'], ['loop', 'Loop'], ['out', 'Out'], ['fx', 'Effects'], ['code', 'Code']]} />
      {tab === 'code' ? <>
        <p className="note">Motions written as code. Click one, then change its sliders or its text under Code on the right.</p>
        <div className="tiles">
          <button type="button" className="tile none" aria-pressed={!!layer && !layer.code} disabled={!layer} onClick={() => applyCode(null)}><i>None</i><span>No code</span></button>
          {codes()}
        </div>
      </> : tab === 'fx' ? <>
        <p className="note">Click to switch on or off. Effects can be combined; their values are under Effects on the right.</p>
        <div className="tiles">
          <button type="button" className="tile none" disabled={!layer} onClick={noEffects}><i>None</i><span>Remove all</span></button>
          {effects()}
        </div>
      </> : <>
      <p className="note">{layer ? `Click to apply to ${layer.name}. Shift+click adds it on top.` : 'Click to add text with this motion.'}</p>
      <div className="tiles">
        <button type="button" className="tile none" aria-pressed={!!layer && !active} disabled={!layer} onClick={() => applyPreset(tab, null)}><i>None</i><span>No motion</span></button>
        {tab !== 'loop' && <button type="button" className="tile none" aria-pressed={active === 'custom'} onClick={() => applyPreset(tab, 'custom')}><i>Custom</i><span>Set every value</span></button>}
        {motions(tab)}
      </div>
      </>}
      </>}
    </div>
  )
}

export function TemplatesPane() {
  return (
    <div className="pbody">
      <FirstSteps />
      <p className="note">{desktop ? 'A template starts a new project.' : 'A template replaces the project. Undo brings the old one back.'}</p>
      <div className="tpls">
        {TEMPLATES.map((t) => {
          const p = t.make(), k = Math.min(220 / p.width, 124 / p.height)
          return (
            <button type="button" className="tpl" key={t.id} onClick={() => void replaceProject(() => t.make(), t.peek, `${t.name} loaded. Press Space to play.`).catch(fail)}>
              <Thumb make={t.make} rest={t.peek} w={Math.round(p.width * k)} h={Math.round(p.height * k)} />
              <b>{t.name}</b><span>{t.note}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
