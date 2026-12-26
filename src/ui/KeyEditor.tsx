import { propName, say, seekKey } from '../actions'
import { changeKeys, reverseKeys, spanOf, stretched } from '../engine/keyframes'
import type { Keyframe } from '../engine/types'
import { animated, keysOf, select, selectKeys, updateAnimated, useStore } from '../store'
import { Ease } from './Curve'
import { fromHex, isColorPath, toHex } from '../engine/paths'
import { Color, Num, Section } from './fields'

/** Time, value and easing of the selected keyframe. `length` is the last allowed time. */
export function KeyEditor({ id, length }: { id: string; length: number }) {
  const key = useStore((s) => s.key), selected = useStore((s) => s.selected)
  const refs = useStore((s) => s.keys)
  useStore((s) => s.project)
  if (key?.layer !== id || !animated(id)) return null
  const keys = keysOf(id, key.prop), k = keys.find((q) => q.t === key.t)
  if (!k) return null
  if (refs.length > 1) {
    const span = spanOf(refs), props = [...new Set(refs.map((r) => propName(r.prop)))]
    const stretch = (to: number) => {
      const at = stretched(refs, to), next = changeKeys(animated(id)!, refs, length, (q) => ({ ...q, t: at(q.t) }))
      if (!next) { say('There is no room: a keyframe would leave the layer or land on another one.', true); return }
      updateAnimated(id, () => next, 'kspan')
      selectKeys(id, refs.map((r) => ({ ...r, t: at(r.t) })))
    }
    return (
      <Section title={`${refs.length} keyframes`}>
        <p className="note wide">{props.join(', ')}. Drag one in the timeline to move them all.</p>
        {span > 0 && <Num label="Length (s)" value={span} step={0.05} min={0.02} max={length} onChange={stretch} />}
        <div className="row wide">
          {span > 0 && <button type="button" title="Play these keyframes backwards" onClick={() => { const r = reverseKeys(animated(id)!, refs); updateAnimated(id, () => r.next); selectKeys(id, r.refs) }}>Reverse</button>}
          <button type="button" title="Smooth start and stop for all of them" onClick={() => updateAnimated(id, (x) => changeKeys(x, refs, Infinity, (q) => ({ ...q, ease: 'easeInOut' })) ?? x)}>Smooth</button>
          <button type="button" title="Even speed for all of them" onClick={() => updateAnimated(id, (x) => changeKeys(x, refs, Infinity, (q) => ({ ...q, ease: 'linear' })) ?? x)}>Linear</button>
        </div>
        <Ease value={k.ease} onChange={(ease) => updateAnimated(id, (x) => changeKeys(x, refs, Infinity, (q) => ({ ...q, ease })) ?? x, 'kease')} />
      </Section>
    )
  }
  const put = (o: Partial<Keyframe>, all = false) => updateAnimated(id, (x) => ({ ...x, tracks: { ...x.tracks, [key.prop]: keysOf(id, key.prop).map((q) => (all || q.t === k.t ? { ...q, ...o } : q)).sort((a, b) => a.t - b.t) } }), 'k' + Object.keys(o))
  const fine = ['scale', 'opacity', 'zoom', 'sx', 'sy', 'mix', 'fx', 'trimStart', 'trimEnd', 'trimShift'].includes(key.prop) || /(scale|fade|opacity|at|size)$|^look|lineHeight/.test(key.prop) && !/^(size|depth|split|background)/.test(key.prop), last = k === keys.at(-1)
  return (
    <Section title={`Keyframe · ${propName(key.prop)}`} extra={<><button type="button" className="link" title="Previous keyframe (J)" onClick={() => seekKey(-1)}>◂</button><button type="button" className="link" title="Next keyframe (L)" onClick={() => seekKey(1)}>▸</button></>}>
      <Num label="Time (s)" value={k.t} step={0.01} min={0} max={length} onChange={(t) => { if (keys.some((q) => q !== k && Math.abs(q.t - t) < 0.004)) return; put({ t }); select(selected, { ...key, t }) }} />
      {isColorPath(key.prop) ? <Color label="Color" value={toHex(k.v)} onChange={(c) => put({ v: fromHex(c) })} /> : <Num label="Value" value={k.v} step={fine ? 0.01 : 1} onChange={(v) => put({ v })} />}
      {last ? <p className="note wide">The last keyframe has no easing: nothing follows it.</p> : <>
        <Ease value={k.ease} onChange={(ease) => put({ ease })} />
        <div className="row wide"><button type="button" onClick={() => put({ ease: k.ease }, true)}>Use for all {keys.length} keyframes</button></div>
      </>}
    </Section>
  )
}
