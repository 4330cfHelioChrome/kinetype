import { PROP_NAMES, seekKey } from '../actions'
import type { Keyframe } from '../engine/types'
import { animated, keysOf, select, updateAnimated, useStore } from '../store'
import { Ease } from './Curve'
import { Num, Section } from './fields'

/** Time, value and easing of the selected keyframe. `length` is the last allowed time. */
export function KeyEditor({ id, length }: { id: string; length: number }) {
  const key = useStore((s) => s.key), selected = useStore((s) => s.selected)
  useStore((s) => s.project)
  if (key?.layer !== id || !animated(id)) return null
  const keys = keysOf(id, key.prop), k = keys.find((q) => q.t === key.t)
  if (!k) return null
  const put = (o: Partial<Keyframe>, all = false) => updateAnimated(id, (x) => ({ ...x, tracks: { ...x.tracks, [key.prop]: keysOf(id, key.prop).map((q) => (all || q.t === k.t ? { ...q, ...o } : q)).sort((a, b) => a.t - b.t) } }), 'k' + Object.keys(o))
  const fine = ['scale', 'opacity', 'zoom'].includes(key.prop), last = k === keys.at(-1)
  return (
    <Section title={`Keyframe · ${PROP_NAMES[key.prop] ?? key.prop}`} extra={<><button type="button" className="link" title="Previous keyframe (J)" onClick={() => seekKey(-1)}>◂</button><button type="button" className="link" title="Next keyframe (L)" onClick={() => seekKey(1)}>▸</button></>}>
      <Num label="Time (s)" value={k.t} step={0.01} min={0} max={length} onChange={(t) => { if (keys.some((q) => q !== k && Math.abs(q.t - t) < 0.004)) return; put({ t }); select(selected, { ...key, t }) }} />
      <Num label="Value" value={k.v} step={fine ? 0.01 : 1} onChange={(v) => put({ v })} />
      {last ? <p className="note wide">The last keyframe has no easing: nothing follows it.</p> : <>
        <Ease value={k.ease} onChange={(ease) => put({ ease })} />
        <div className="row wide"><button type="button" onClick={() => put({ ease: k.ease }, true)}>Use for all {keys.length} keyframes</button></div>
      </>}
    </Section>
  )
}
