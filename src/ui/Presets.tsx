import { memo, useEffect, useRef, useState } from 'react'
import { applyPreset, say, setPresetTab, useUi } from '../actions'
import { IN_OUT, LOOPS, makeAnim, makeLoop } from '../engine/presets'
import { emptyProject, makeText, TEMPLATES } from '../engine/project'
import { renderFrame } from '../engine/render'
import type { Project } from '../engine/types'
import { images, loadFonts, mediaVersion, onMedia } from '../media'
import { pause, seek } from '../player'
import { select, update, useStore } from '../store'
import { Seg } from './fields'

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

const TILE = { width: 260, height: 140, background: { type: 'transparent' as const, color: '#000000', color2: '#000000', angle: 0 } }
const inTile = (id: string) => () => emptyProject({ ...TILE, duration: 1.8, layers: [makeText('Type', { size: 84, weight: 800, end: 1.8, fill: { color: '#e8eaee', color2: null, angle: 0 }, in: makeAnim(id) })] })
const outTile = (id: string) => () => emptyProject({ ...TILE, duration: 1.8, layers: [makeText('Type', { size: 84, weight: 800, end: 1.8, fill: { color: '#e8eaee', color2: null, angle: 0 }, out: makeAnim(id) })] })
const loopTile = (id: string) => () => emptyProject({ ...TILE, duration: 3, layers: [makeText('Type', { size: 84, weight: 800, end: 3, fill: { color: '#e8eaee', color2: null, angle: 0 }, loop: makeLoop(id) })] })
const REST: Record<string, number> = { type: 0.14, scatter: 0.12, blur: 0.25, rise: 0.14, fall: 0.14, left: 0.1, right: 0.1, wipe: 0.36, draw: 0.75, spread: 0.12, gather: 0.12, glitch: 0.3, scramble: 0.4, slam: 0.27, fade: 0.2, drop: 0.3 }
const TILES = {
  in: IN_OUT.map((p) => ({ id: p.id, name: p.name, make: inTile(p.id), rest: REST[p.id] ?? 0.2 })),
  out: IN_OUT.map((p) => ({ id: p.id, name: p.name, make: outTile(p.id), rest: 1.8 - (REST[p.id] ?? 0.2) })),
  loop: LOOPS.map((p) => ({ id: p.id, name: p.name, make: loopTile(p.id), rest: p.id === 'blink' ? 0.1 : 1.4 })),
}

export function PresetsPane() {
  const tab = useUi().presetTab
  const layer = useStore((s) => s.project.layers.find((l) => l.id === s.selected[0]))
  const active = layer?.[tab]?.preset
  return (
    <div className="pbody">
      <Seg label="Preset type" value={tab} onChange={setPresetTab} options={[['in', 'In'], ['loop', 'Loop'], ['out', 'Out']]} />
      <p className="note">{layer ? `Click to apply to ${layer.name}.` : 'Click to add text with this motion.'}</p>
      <div className="tiles">
        <button type="button" className="tile none" aria-pressed={!!layer && !active} disabled={!layer} onClick={() => applyPreset(tab, null)}><i>None</i><span>No motion</span></button>
        {TILES[tab].map((t) => (
          <button type="button" className="tile" key={tab + t.id} aria-pressed={active === t.id} onClick={() => applyPreset(tab, t.id)}>
            <Thumb make={t.make} rest={t.rest} w={104} h={56} /><span>{t.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function TemplatesPane() {
  return (
    <div className="pbody">
      <p className="note">A template replaces the project. Undo brings the old one back.</p>
      <div className="tpls">
        {TEMPLATES.map((t) => {
          const p = t.make(), k = Math.min(220 / p.width, 124 / p.height)
          return (
            <button type="button" className="tpl" key={t.id} onClick={() => { pause(); update(() => t.make()); select([]); seek(t.peek); say(`${t.name} loaded. Press Space to play.`) }}>
              <Thumb make={t.make} rest={t.peek} w={Math.round(p.width * k)} h={Math.round(p.height * k)} />
              <b>{t.name}</b><span>{t.note}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
