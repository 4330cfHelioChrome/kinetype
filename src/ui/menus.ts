import { addCounter, addMarker, addMotion, editParts, setTool, addShape, addText, applyCode, applyEffect, applyPreset, beatFromMusic, beats, changeBeatHere, cutToMarkers, focusText, keepCode, noEffects, openBeat, openDialog, openTab, pickAudio, pickImage, propName, saveStyle, say, sequenceSelected, setScene, snapToBeat } from '../actions'
import { COVERS } from '../engine/scenes'
import { closeGaps, coverHere, detachSound, editClips, fitClips, freezeHere, joinNext, pickSound, pickVideo, removeClosing, replaceClip, setClipSpeed, splitHere, toRow, trimHere, turnClips } from '../clips'
import { hasInk, isPicture, isSound, LOOKS, nextInRow, TRANSITIONS } from '../engine/clip'
import { desktop } from '../desktop'
import { save } from '../files'
import { canHave, EFFECTS } from '../engine/effects'
import { changeKeys, dropKeys, keyAt, propAt, reverseKeys, toggleKey, withKeys, type Animated, type KeyRef } from '../engine/keyframes'
import { alignLayer, fitText, type AlignTo } from '../engine/layers'
import { IN_OUT, LOOPS } from '../engine/presets'
import { REST_CAMERA, REST_PROPS } from '../engine/project'
import { firstBars, removePart } from '../engine/tempo'
import type { Layer, ShapeKind } from '../engine/types'
import { now, seek, setRange } from '../player'
import { animated, CAMERA, canPaste, copy, copyStyle, duplicate, get, keysOf, PROJECT, paste, pasteKey, pasteStyle, project, redo, removeSelected, reorder, reorderTo, rowsOf, select, selectKeys, splitSelected, undo, update, updateAnimated, updateLayers } from '../store'
import { frameSelection, keyAll, resetCamera } from './CameraPane'
import type { Entries, Entry } from './ContextMenu'

export const SHAPES: [Exclude<ShapeKind, 'path'>, string][] = [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['arrow', 'Arrow'], ['bubble', 'Speech bubble'], ['heart', 'Heart'], ['cross', 'Plus'], ['triangle', 'Triangle'], ['star', 'Star'], ['polygon', 'Polygon']]
const EASES: [string, string][] = [['easeInOut', 'Smooth'], ['linear', 'Linear'], ['easeIn', 'Slow start'], ['easeOut', 'Slow end'], ['expoOut', 'Sharp stop'], ['backOut', 'Overshoot'], ['elasticOut', 'Elastic'], ['bounceOut', 'Bounce'], ['hold', 'Hold']]
export const BLENDS: [Layer['blend'], string][] = [['source-over', 'Normal'], ['multiply', 'Multiply'], ['darken', 'Darken'], ['color-burn', 'Burn'], ['screen', 'Screen'], ['lighten', 'Lighten'], ['color-dodge', 'Dodge'], ['lighter', 'Add'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Brightness']]
const ALIGN: [AlignTo, string][] = [['left', 'Left'], ['centerX', 'Center horizontally'], ['right', 'Right'], ['top', 'Top'], ['centerY', 'Center vertically'], ['bottom', 'Bottom']]
type Point = { x: number; y: number }
/** Runs a command that works at the playhead at another time. */
const at = (t: number, fn: () => void) => () => { seek(t, true); fn() }
const pasteHere = (): Entry => ({ name: 'Paste', key: 'Ctrl+V', off: !canPaste().layers, run: () => paste() })
const history = (): Entries => [{ name: 'Undo', key: 'Ctrl+Z', off: !get().past.length, run: undo }, { name: 'Redo', key: 'Ctrl+Shift+Z', off: !get().future.length, run: redo }]

/** Makes sure that a menu works on what was clicked: a selection stays when the layer belongs to it. */
export const pickLayer = (id: string) => { const { selected, key } = get(); if (!selected.includes(id)) select([id]); else if (key) select(selected) }

export function layerMenu(l: Layer, under: Layer[] = []): [string, Entries] {
  const p = project(), ids = get().selected, all = p.layers.filter((x) => ids.includes(x.id)), many = all.length > 1, t = now(), text = l.type === 'text'
  const each = (fn: (x: Layer) => Layer) => () => updateLayers(ids, fn)
  // Locks and hides whole rows, as the buttons of the timeline do. Locked layers have to be reachable here.
  const flag = (o: Partial<Layer>) => () => { const rows = new Set(all.map((x) => x.row)); update((q) => ({ ...q, layers: q.layers.map((x) => (rows.has(x.row) ? ({ ...x, ...o } as Layer) : x)) })) }
  const lock: Entry = { name: 'Locked', on: l.locked, run: flag({ locked: !l.locked }) }, hide: Entry = { name: l.visible ? 'Hide' : 'Show', run: flag({ visible: !l.visible }) }
  const others: Entry = { name: 'Select what lies here', more: under.length > 1 ? under.map((x) => ({ name: x.name, on: ids.includes(x.id), run: () => select([x.id]) })) : [] }
  const title = many ? `${all.length} layers` : l.name
  if (l.locked) return [title, [lock, hide, others, { name: 'Copy', key: 'Ctrl+C', run: copy }]]
  const rows = rowsOf(p).filter((r) => !all.some((x) => x.row === r)).reverse(), inside = t > l.start && t < l.end
  const clip = l.type === 'video' ? l : null, moves = !!clip && clip.speed > 0
  const cuts: Entries = [
    { name: 'Split at the playhead', key: 'S', off: !inside, run: splitHere }, { name: 'Cut off the start up to here', key: '[', off: !inside, run: () => trimHere('start') }, { name: 'Cut off the end from here', key: ']', off: !inside, run: () => trimHere('end') },
    { name: 'Delete and close the gap', key: 'Shift+Del', run: removeClosing }, { name: 'Close all gaps of the row', run: closeGaps },
  ]
  const playing: Entries = clip ? [
    moves && { name: 'Speed', more: [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8].map((v) => ({ name: `${v}×`, on: clip.speed === v, run: () => setClipSpeed(v) })) },
    moves && { name: 'Play backwards', on: clip.reverse, run: turnClips },
    moves && !clip.soundOnly && { name: 'Freeze this picture', off: !inside, run: () => freezeHere() },
    moves && { name: 'Sound', more: [{ name: 'Muted', on: clip.muted, run: () => editClips((x) => ({ ...x, muted: !clip.muted })) }, ...[0.25, 0.5, 1, 1.5, 2].map((v) => ({ name: `${v * 100}%`, on: !clip.muted && clip.volume === v, run: () => editClips((x) => ({ ...x, volume: v, muted: false })) })), '' as const, { name: 'Fade in and out', on: clip.fadeIn > 0 && clip.fadeOut > 0, run: () => editClips((x) => ({ ...x, fadeIn: clip.fadeIn > 0 && clip.fadeOut > 0 ? 0 : 0.5, fadeOut: clip.fadeIn > 0 && clip.fadeOut > 0 ? 0 : 0.5 })) }, !clip.soundOnly && { name: 'Detach the sound', run: detachSound }] },
    !many && { name: 'Replace the file', run: () => void replaceClip(l.id) },
  ] : []
  const others2 = [...new Set(p.layers.filter((x) => x.type === 'video' && !all.some((y) => y.row === x.row)).map((x) => x.row))]
  const place: Entry = { name: 'Timeline row', more: [{ name: 'A new row', run: () => toRow(null) }, ...others2.map((r) => ({ name: p.layers.find((x) => x.row === r)!.name, run: () => toRow(r) }))] }
  if (isSound(l)) return [title, [...playing, '', ...cuts, '', { name: 'Copy', key: 'Ctrl+C', run: copy }, pasteHere(), { name: 'Duplicate', key: 'Ctrl+D', run: duplicate }, { name: 'Delete', key: 'Del', run: removeSelected }, '', place, lock, hide]]
  return [title, [
    ...playing,
    isPicture(l) && { name: 'Size', more: [{ name: 'Fill the canvas', run: () => fitClips('fill') }, { name: 'Fit inside', run: () => fitClips('fit') }] },
    isPicture(l) && { name: 'Color look', more: LOOKS.map((x) => ({ name: x.name, on: JSON.stringify(x.adjust) === JSON.stringify(l.adjust), run: each((y) => (isPicture(y) ? { ...y, adjust: x.adjust } : y)) })) },
    nextInRow(p, l) && { name: 'Into the next clip', more: TRANSITIONS.map(([id, n]) => ({ name: n, run: () => joinNext(id) })) },
    text && !many && { name: 'Edit text', run: focusText },
    hasInk(l) && !many && { name: text ? 'Edit letters' : 'Edit points', key: 'E', run: editParts },
    l.type === 'shape' && { name: 'Change shape', more: SHAPES.map(([k, n]) => ({ name: n, on: l.shape === k, run: each((x) => (x.type === 'shape' ? { ...x, shape: k } : x)) })) },
    others,
    '',
    { name: 'Copy', key: 'Ctrl+C', run: copy }, pasteHere(), { name: 'Duplicate', key: 'Ctrl+D', run: duplicate }, { name: 'Delete', key: 'Del', run: removeSelected },
    '',
    { name: 'In motion', more: [{ name: 'None', on: !l.in, run: () => applyPreset('in', null) }, '', ...IN_OUT.map((x) => ({ name: x.name, on: l.in?.preset === x.id, run: () => applyPreset('in', x.id) }))] },
    { name: 'Loop', more: [{ name: 'None', on: !l.loop, run: () => applyPreset('loop', null) }, '', ...LOOPS.map((x) => ({ name: x.name, on: l.loop?.preset === x.id, run: () => applyPreset('loop', x.id) }))] },
    { name: 'Out motion', more: [{ name: 'None', on: !l.out, run: () => applyPreset('out', null) }, '', ...IN_OUT.map((x) => ({ name: x.name, on: l.out?.preset === x.id, run: () => applyPreset('out', x.id) }))] },
    { name: 'Add motion on top', more: ([['in', 'In'], ['loop', 'Loop'], ['out', 'Out']] as const).map(([ph, n]) => ({ name: n, more: (ph === 'loop' ? LOOPS : IN_OUT).map((x) => ({ name: x.name, run: () => addMotion(ph, x.id) })) })) },
    { name: 'Effects', more: [...EFFECTS.filter((e) => canHave(e, l)).map((e) => ({ name: e.name, on: e.on(l), run: () => applyEffect(e) })), '', { name: 'Remove all', run: noEffects }] },
    { name: 'Motion code', more: [{ name: 'Edit code', run: () => openTab('code') }, l.code && { name: 'Add to workspace', run: () => void keepCode() }, l.code && { name: 'Remove code', run: () => applyCode(null) }] },
    '',
    { name: 'Position', more: [...ALIGN.map(([to, n]) => ({ name: n, run: each((x) => alignLayer(project(), x, to)) })), '', text && { name: 'Fit to the canvas', run: each((x) => (x.type === 'text' ? fitText(project(), x) : x)) },
      { name: 'Flip horizontally', run: each((x) => flip(x, 'sx')) }, { name: 'Flip vertically', run: each((x) => flip(x, 'sy')) }, { name: 'Reset size and rotation', run: each((x) => dropKeysOf(x, ['scale', 'sx', 'sy', 'rotation', 'skew'])) }] },
    { name: 'Order', more: [{ name: 'To the front', run: () => reorderTo(1) }, { name: 'Forward', key: 'Ctrl+]', run: () => reorder(1) }, { name: 'Backward', key: 'Ctrl+[', run: () => reorder(-1) }, { name: 'To the back', run: () => reorderTo(-1) }] },
    { name: 'Time', more: [
      ...cuts, '',
      { name: 'Start at the playhead', off: t >= p.duration, run: each((x) => ({ ...x, start: t, end: t + x.end - x.start })) },
      { name: 'End at the playhead', off: t <= l.start + 0.05, run: each((x) => (t > x.start + 0.05 ? { ...x, end: t } : x)) },
      { name: 'Last to the end', run: each((x) => ({ ...x, end: Math.max(x.start + 0.05, project().duration) })) },
      place, '', { name: 'Move to the beat', key: 'Q', run: snapToBeat }, many && { name: 'One per beat', run: cutToMarkers }, many && { name: 'One after another', run: () => sequenceSelected(null) }, many && { name: '0.1 s apart', run: () => sequenceSelected(0.1) }] },
    text && { name: 'Split into', more: ([['word', 'Words'], ['line', 'Lines'], ['char', 'Letters']] as const).map(([u, n]) => ({ name: n, run: () => { const c = splitSelected(u); say(`Split into ${c} layers.`) } })) },
    { name: 'Show only inside', more: rows.length ? [{ name: 'No mask', on: !l.mask, run: each((x) => ({ ...x, mask: null })) }, ...rows.map((r) => ({ name: p.layers.find((x) => x.row === r)!.name, on: l.mask?.row === r, run: each((x) => ({ ...x, mask: { row: r, invert: x.mask?.invert ?? false } })) })), '', l.mask && { name: 'Outside instead', on: l.mask.invert, run: each((x) => (x.mask ? { ...x, mask: { ...x.mask, invert: !l.mask!.invert } } : x)) }] : [] },
    { name: 'Blend', more: BLENDS.map(([b, n]) => ({ name: n, on: l.blend === b, run: each((x) => ({ ...x, blend: b })) })) },
    '',
    { name: 'Style', more: [{ name: 'Copy style', key: 'Ctrl+Alt+C', run: () => { copyStyle(); say('Style copied.') } }, { name: 'Paste style', key: 'Ctrl+Alt+V', off: !canPaste().style, run: () => { pasteStyle() } }, { name: 'Save style to workspace', run: saveStyle }] },
    { name: 'Show with the camera here', key: 'F', off: l.pinned, run: frameSelection },
    lock, hide,
  ]]
}
/** Mirrors a layer: the value and all its keyframes. */
const flip = (l: Layer, p: 'sx' | 'sy'): Layer => ({ ...l, props: { ...l.props, [p]: -l.props[p] }, tracks: l.tracks[p] ? { ...l.tracks, [p]: l.tracks[p]!.map((k) => ({ ...k, v: -k.v })) } : l.tracks })
const dropKeysOf = (l: Layer, names: (keyof Layer['props'])[]): Layer => {
  const tracks = { ...l.tracks }, props = { ...l.props }
  for (const n of names) { delete tracks[n]; props[n] = REST_PROPS[n] }
  return { ...l, tracks, props }
}

const addMore = (o?: Point): Entries => [{ name: 'Text', icon: 'text', key: 'T', run: () => addText(o) }, { name: 'Counting number', icon: 'number', run: () => addCounter(o) }, { name: 'Shape', icon: 'shape', more: SHAPES.map(([k, n]) => ({ name: n, icon: k, run: () => addShape(k, o) })) }, { name: 'Pen', icon: 'pen', key: 'P', run: () => setTool('pen') }, { name: 'Freehand', icon: 'draw', key: 'D', run: () => setTool('draw') }, { name: 'Image', icon: 'image', run: () => void pickImage() }, { name: 'Video', icon: 'video', run: () => void pickVideo() }, { name: 'Sound clip', icon: 'sound', run: () => void pickSound() }, { name: 'Scene transition', icon: 'cover', more: COVERS.map(([k, n]) => ({ name: n, run: () => coverHere(k) })) }]
export const stageMenu = (o: Point, scene: boolean): [string, Entries] => ['Canvas', [
  ...addMore(o), '', pasteHere(), { name: 'Select all', key: 'Ctrl+A', off: !project().layers.length, run: () => select(project().layers.map((l) => l.id)) }, '',
  { name: 'Background and size', run: () => { select([]); openTab('props') } }, { name: 'Whole scene', on: scene, run: () => setScene(!scene) }, { name: 'Select the camera', key: 'C', run: () => select([CAMERA]) }, '', ...history(),
]]

export function cameraMenu(): [string, Entries] {
  const keyed = Object.keys(project().camera.tracks).length > 0
  return ['Camera', [
    { name: 'Settings', run: () => { select([CAMERA]); openTab('props') } }, { name: 'Keyframe the position', key: 'K', run: keyAll }, { name: 'Show everything here', run: () => { select([]); frameSelection(); select([CAMERA]) } }, '',
    { name: 'Remove all keyframes', off: !keyed, run: () => updateAnimated(CAMERA, (c) => dropKeys(c, Object.entries(c.tracks).flatMap(([prop, ks]) => (ks ?? []).map((k) => ({ prop, t: k.t }))))) }, { name: 'Reset the camera', run: resetCamera },
  ]]
}

const refsOf = (id: string, prop?: string): KeyRef[] => Object.entries(animated(id)?.tracks ?? {}).flatMap(([n, ks]) => (!prop || n === prop ? (ks ?? []).map((k) => ({ prop: n, t: k.t })) : []))
/** `start` is where the owner begins on the timeline. */
export function keyMenu(id: string, prop: string, t: number, start: number, locked: boolean): [string, Entries] {
  if (!get().keys.some((r) => r.prop === prop && r.t === t) || get().key?.layer !== id) selectKeys(id, [{ prop, t }])
  const refs = get().keys, ease = keysOf(id, prop).find((k) => k.t === t)?.ease
  const title = refs.length > 1 ? `${refs.length} keyframes` : `${propName(prop)} keyframe`
  return [title, [
    { name: 'Go to it', run: () => seek(start + t, true) }, '',
    { name: 'Copy', key: 'Ctrl+C', run: copy }, { name: 'Delete', key: 'Del', off: locked, run: removeSelected }, '',
    { name: 'Easing to the next', off: locked, more: EASES.map(([e, n]) => ({ name: n, on: ease === e, run: () => updateAnimated(id, (o) => changeKeys(o, refs, Infinity, (k) => ({ ...k, ease: e })) ?? o) })) },
    { name: 'Edit curve', run: () => openTab('props') },
    refs.length > 1 && { name: 'Reverse', off: locked, run: () => { const r = reverseKeys(animated(id)!, refs); updateAnimated(id, () => r.next); selectKeys(id, r.refs) } },
    { name: 'Move to the beat', key: 'Q', off: locked, run: snapToBeat }, '',
    { name: `Select all of ${propName(prop)}`, run: () => selectKeys(id, refsOf(id, prop)) }, { name: 'Select all keyframes', run: () => selectKeys(id, refsOf(id)) },
  ]]
}
/** The free part of a keyframe row. */
export function trackMenu(id: string, prop: string, t: number, start: number, length: number, locked: boolean): [string, Entries] {
  const local = Math.min(length, Math.max(0, t - start))
  return [propName(prop), [
    { name: 'Add a keyframe here', off: locked, run: () => { updateAnimated(id, (o) => (keyAt(o, prop, local) ? o : toggleKey(o, prop, local))); selectKeys(id, [{ prop, t: local }]) } },
    { name: 'Paste keyframes here', off: locked || !canPaste().keys, run: () => { pasteKey(start + local) } }, '',
    { name: 'Select all of this row', run: () => selectKeys(id, refsOf(id, prop)) }, { name: 'Remove all of this row', off: locked, run: () => updateAnimated(id, (o) => dropKeys(o, refsOf(id, prop))) },
  ]]
}
/** The name of a property in the panel on the right. `t` counts from the start of the layer. */
export function propMenu(id: string, prop: string, label: string, t: number, targets: string[]): [string, Entries] {
  const o = animated(id)!, keys = o.tracks[prop] ?? [], here = keyAt(o, prop, t), rest = (id === CAMERA ? REST_CAMERA : REST_PROPS) as Record<string, number>
  const all = (fn: (x: Animated<string>) => Animated<string>) => () => { if (id === CAMERA || id === PROJECT) updateAnimated(id, fn); else updateLayers(targets, (l) => fn(l as unknown as Animated<string>) as unknown as Layer) }
  return [label, [
    { name: here ? 'Remove this keyframe' : 'Add a keyframe here', run: () => updateAnimated(id, (x) => toggleKey(x, prop, t)) },
    keys.length > 0 && { name: 'Select its keyframes', run: () => selectKeys(id, refsOf(id, prop)) },
    keys.length > 0 && { name: 'Remove all its keyframes', run: all((x) => { const v = propAt(x, prop, t), tracks = { ...x.tracks }; delete tracks[prop]; return withKeys<string, Animated<string>>({ ...x, tracks }, prop, [], v) }) }, '',
    prop in rest && { name: `Reset to ${rest[prop]}`, run: all((x) => { const tracks = { ...x.tracks }; delete tracks[prop]; return { ...x, tracks, props: { ...x.props, [prop]: rest[prop] } } }) },
  ]]
}

export const timeMenu = (t: number, ranged: boolean): [string, Entries] => [`${t.toFixed(2)} s`, [
  { name: 'Go here', run: () => seek(t, true) }, '',
  { name: 'Set a marker here', key: 'M', run: at(t, addMarker) }, { name: project().tempo ? 'Change the beat here' : 'Set the beat', key: project().tempo ? 'Shift+B' : 'B', run: project().tempo ? at(t, changeBeatHere) : () => openBeat() }, '',
  { name: 'Repeat from here', key: 'I', run: at(t, () => setRange('a')) }, { name: 'Repeat up to here', key: 'O', run: at(t, () => setRange('b')) }, ranged && { name: 'Repeat everything', run: () => setRange(null) }, '',
  { name: 'End the project here', off: t < 0.1, run: () => { update((p) => ({ ...p, duration: Math.max(0.1, Math.round(t * 100) / 100) })); say('Layers behind the new end stay in the project.') } },
  { name: 'Remove all markers', off: !project().markers.length, run: () => update((p) => ({ ...p, markers: [] })) },
]]
export const markerMenu = (m: number): [string, Entries] => ['Marker', [{ name: 'Go to it', run: () => seek(m, true) }, { name: 'Remove', run: () => update((p) => ({ ...p, markers: p.markers.filter((x) => x !== m) })) }, { name: 'Remove all markers', run: () => update((p) => ({ ...p, markers: [] })) }]]
export function partMenu(i: number): [string, Entries] {
  const tempo = project().tempo!
  return [`Beat from bar ${firstBars(tempo.parts)[i]}`, [{ name: 'Edit', run: () => openBeat(i) }, { name: 'Go to it', run: () => seek(tempo.parts[i].at, true) }, '', i > 0 && { name: 'Remove this change', run: () => update((p) => ({ ...p, tempo: p.tempo && removePart(p.tempo, i) })) }, { name: 'Remove the beat', run: () => update((p) => ({ ...p, tempo: null })) }]]
}
/** A free place in the rows of the timeline. */
export const laneMenu = (t: number, row?: string): [string, Entries] => [`${t.toFixed(2)} s`, [
  { name: 'Add here', more: addMore().map((e) => (e && typeof e === 'object' ? { ...e, run: e.run && at(t, e.run), more: e.more?.map((m) => (m && typeof m === 'object' ? { ...m, run: m.run && at(t, m.run) } : m)) } : e)) },
  { ...pasteHere(), name: 'Paste layers' }, '', row !== undefined && { name: 'Select this row', run: () => select(project().layers.filter((l) => l.row === row).map((l) => l.id)) }, { name: 'Select all layers', key: 'Ctrl+A', off: !project().layers.length, run: () => select(project().layers.map((l) => l.id)) }, '',
  { name: 'Go here', run: () => seek(t, true) }, { name: 'Set a marker here', key: 'M', run: at(t, addMarker) },
]]
export function audioMenu(): [string, Entries] {
  const a = project().audio!, set = (o: object) => () => update((p) => ({ ...p, audio: p.audio && { ...p.audio, ...o } }))
  return ['Music', [
    { name: 'Settings', run: () => { select([]); openTab('props') } }, { name: 'Replace', run: () => void pickAudio() }, '',
    { name: 'Beat from the music', run: beatFromMusic }, { name: 'Detect beats', run: beats }, { name: 'Lyrics', run: () => openDialog('lyrics') }, '',
    { name: 'Start at the playhead', run: set({ start: now() }) }, { name: 'Start at 0 s', off: !a.start, run: set({ start: 0 }) }, { name: 'Muted', on: a.volume === 0, run: set({ volume: a.volume === 0 ? 1 : 0 }) }, '', { name: 'Remove', run: set0 },
  ]]
}
const set0 = () => update((p) => ({ ...p, audio: null }))
export function presetMenu(phase: 'in' | 'out' | 'loop', id: string, name: string): [string, Entries] {
  const texts = project().layers.filter((l) => l.type === 'text' && !l.locked).map((l) => l.id)
  const every = (ph: typeof phase): Entry => ({ name: ph === 'loop' ? 'Use for all texts' : `Use for all texts as ${ph}`, off: !texts.length, run: () => { select(texts); applyPreset(ph, id) } })
  const top: Entry = { name: 'Add on top', key: 'Shift+click', off: !get().selected.length, run: () => addMotion(phase, id) }
  if (phase === 'loop') return [name, [{ name: 'Use', run: () => applyPreset('loop', id) }, top, every('loop')]]
  return [name, [{ name: 'Use as in', run: () => applyPreset('in', id) }, { name: 'Use as out', run: () => applyPreset('out', id) }, { name: 'Use for both', run: () => { applyPreset('out', id); applyPreset('in', id) } }, top, '', every('in'), every('out')]]
}
/** Everywhere else. */
export const appMenu = (): [string, Entries] => ['Kinetype', [...history(), '', { name: 'Save', key: 'Ctrl+S', run: () => void save() }, !!desktop && { name: 'Library', key: 'Ctrl+L', run: () => openDialog('library') }, { name: 'Export', key: 'Ctrl+E', run: () => openDialog('export') }, '', { name: 'Quick help', key: '?', run: () => openDialog('help') }]]
