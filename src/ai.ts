import { useSyncExternalStore } from 'react'
import { fail, importAudio, importFont, say } from './actions'
import { desktop, systemFonts, type AiState, type FfFormat } from './desktop'
import { changeCamera, changeLayers, changeProject, describeLayer, editClips, type ClipStep, describeProject, dropLayers, listLayers, type LayerChange, type Outcome } from './engine/ai'
import { AI_GUIDE } from './engine/aiGuide'
import { detectBeats } from './engine/beats'
import { easing } from './engine/easing'
import { evalTrack, propAt, type Animated } from './engine/keyframes'
import { scalePath } from './engine/curve'
import { isColorPath } from './engine/paths'
import { around, arrangeLayers, restBounds, type Arrange } from './engine/arrange'
import { flies, restTime, review } from './engine/review'
import { taste } from './engine/taste'
import { addCover, type CoverKind } from './engine/scenes'
import { drawGraphs, faint, type Graph } from './look'
import { closeCircle } from './engine/layers'
import { TEMPLATES, uid } from './engine/project'
import { layerBox } from './engine/render'
import { estimateTempo, stepsIn } from './engine/tempo'
import { halve, loudness, placeLines, type Phrase, type Placed } from './engine/listen'
import { retime } from './engine/retime'
import type { Asset, Layer, Project } from './engine/types'
import { frameSource, outputSize, prepare } from './export/frames'
import { encodeNative, EXT } from './export/native'
import { fileName } from './export/web'
import { openFromLibrary, replaceProject, save } from './files'
import { KOREAN_FONTS, LATIN_FONTS } from './fonts'
import { library } from './library'
import { readClip } from './clips'
import { loadTrack, trackOf } from './track'
import { hear, isHearing, STEPS, wordsOf } from './listen'
import { audioBuffer, audioMono, decodeImage, images, loadAssets, loadFonts, readDataUrl } from './media'
import { isPlaying, now, pause, seek, toggle } from './player'
import { get, project, redo, select, undo, update } from './store'

// Carries out what an AI program asks for. The desktop shell checks the arguments (electron/mcp) and passes them on.

let state: AiState | null = null
const subs = new Set<() => void>()
const set = (s: AiState) => { state = s; subs.forEach((f) => f()) }
export const useAi = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
export const refreshAi = async () => { if (desktop) set(await desktop.aiState()) }
export const switchAi = async (on: boolean) => { set(await desktop!.aiSwitch(on)); if (state?.error) say(state.error, true) }
export const newAiKey = async () => set(await desktop!.aiNewKey())

type Args = Record<string, unknown>
const text = (v: unknown) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] })
const r2 = (v: number) => Math.round(v * 100) / 100
const lines = (...s: (string | false | undefined)[]) => s.filter(Boolean).join('\n')

const sizeOf = (l: Layer) => { const t = restTime(l) - l.start, b = layerBox(l, t), s = Math.abs(propAt(l, 'scale', t)); return { w: b.w * s, h: b.h * s } }
/** What the eye would notice at once: text beyond the canvas, and fonts that are not there. */
async function remarks(p: Project, ids: string[]): Promise<string[]> {
  const out = review(p, ids), mine = p.layers.filter((l) => ids.includes(l.id))
  const known = new Set([...LATIN_FONTS, ...KOREAN_FONTS, ...library().fonts.map((f) => f.name), ...Object.values(p.assets).filter((a) => a.kind === 'font').map((a) => a.name)])
  const odd = [...new Set(mine.flatMap((l) => (l.type === 'text' && !known.has(l.font) ? [l.font] : [])))]
  if (odd.length) { const sys = new Set(await systemFonts()), gone = odd.filter((f) => !sys.has(f)); if (gone.length) out.push(`Font not found: ${gone.join(', ')}. A plain font is shown instead. See get_reference "fonts".`) }
  return out
}
/** Marks of keyframes in the timeline may point at ones that were replaced. */
const change = (p: Project) => { update(() => p); if (get().key) select(get().selected) }

async function setLayers(a: Args) {
  const list = a.layers as LayerChange[], shared = (a.defaults ?? {}) as LayerChange
  const dims = (id: string) => { const i = images.get(id) as HTMLImageElement | undefined; return i ? { w: i.naturalWidth || 400, h: i.naturalHeight || 400 } : null }
  // Fonts have to be there before a text can be measured. The change itself is made without a pause, on the project as it is then.
  if ([shared, ...list].some((c) => (c.path as { fit?: boolean } | undefined)?.fit || c.fitWidth)) await loadFonts(changeLayers(project(), list, dims, shared).project)
  const o: Outcome = changeLayers(project(), list, dims, shared)
  change({ ...o.project, layers: o.project.layers.map((l) => {
    if (o.widths[l.id] && l.type === 'text') {
      if (l.tracks.size?.length) { o.notes.push(`"${l.name}": "fitWidth" does nothing, because "size" has keyframes.`); return l }
      const k = (o.project.width * o.widths[l.id]) / Math.max(1, sizeOf(l).w)
      return { ...l, size: Math.max(1, Math.round(l.size * k * 10) / 10), path: l.path && scalePath(l.path, k) }
    }
    if (!o.fit.includes(l.id) || l.type !== 'text') return l
    const round = closeCircle(l)
    o.notes.push(`"${l.name}": a full turn is ${r2(Math.PI * 2 * round.path!.radius)} px of "along".`)
    // Keyframes that came with this call are meant as they are.
    return list.some((c) => c.id ? c.id === l.id && c.keyframes : c.keyframes && o.ids.indexOf(l.id) >= 0 && !c.ids) ? { ...round, tracks: l.tracks } : round
  }) })
  const added = list.filter((c) => !c.id && !c.ids).length, changed = o.ids.length - added
  say(`AI: ${[added && `${added} ${added === 1 ? 'layer' : 'layers'} added`, changed && `${changed} changed`].filter(Boolean).join(', ')}`)
  const p = project()
  await loadFonts(p)
  const notes = [...o.notes, ...(await remarks(p, o.ids))]
  return text(lines(...o.ids.map((id) => { const l = p.layers.find((x) => x.id === id)!, b = sizeOf(l); return `${id} "${l.name}" ${r2(l.start)}-${r2(l.end)} s, ${Math.round(b.w)} x ${Math.round(b.h)} px at ${r2(l.props.x)}, ${r2(l.props.y)}` }), ...notes.map((n) => `Note: ${n}`)))
}

/** The arrangement in which the pictures of a sheet get as large as possible. Larger sheets would be made smaller by the AI program anyway. */
const SHEET = 1560, HEAD = 20, GAP = 6
function sheetOf(n: number, ratio: number, wish?: number) {
  let best = { cols: 1, w: 0 }
  for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), w = Math.min((SHEET - GAP * (cols - 1)) / cols, ((SHEET - GAP * (rows - 1)) / rows - HEAD) * ratio); if (w > best.w + 1) best = { cols, w } }
  return { cols: best.cols, w: Math.floor(Math.min(best.w, wish ?? (n === 1 ? 960 : 640))) }
}
const picture = (c: HTMLCanvasElement) => { const data = c.toDataURL('image/jpeg', 0.86); return { type: 'image', data: data.slice(data.indexOf(',') + 1), mimeType: 'image/jpeg' } }

async function showFrames(a: Args) {
  const p = project(), last = Math.max(0, p.duration - 0.001), from = (a.from as number) ?? 0, to = (a.to as number) ?? p.duration, count = (a.count as number) ?? 9
  if (!a.times && a.from === undefined && a.to === undefined && a.count === undefined) throw new Error('Give "times", or "from" and "to".')
  if (!a.times && to <= from) throw new Error('"to" must be after "from".')
  const times = ((a.times as number[]) ?? Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1))).map((t) => Math.min(t, last)), n = times.length
  const { cols, w } = sheetOf(n, p.width / p.height, a.width as number), rows = Math.ceil(n / cols)
  await prepare(p)
  const src = frameSource(p, { height: (Math.min(p.width, p.height) * w) / p.width, fps: 1, motionBlur: 1 }, false), wide = Math.min(src.width, Math.floor((p.width * src.height) / p.height)), head = n === 1 ? 0 : HEAD, gap = n === 1 ? 0 : GAP, sheet = document.createElement('canvas')
  sheet.width = cols * wide + (cols - 1) * gap; sheet.height = rows * (src.height + head) + (rows - 1) * gap
  const c = sheet.getContext('2d')!
  c.fillStyle = '#000'; c.fillRect(0, 0, sheet.width, sheet.height)
  try { for (const [i, t] of times.entries()) {
    const x = (i % cols) * (wide + gap), y = Math.floor(i / cols) * (src.height + head + gap)
    await src.draw(t)
    if (head) { c.fillStyle = '#fff'; c.font = '14px "IBM Plex Sans", sans-serif'; c.fillText(`${r2(t)} s`, x + 4, y + 15) }
    // Gray stands for transparent.
    c.fillStyle = '#7f7f7f'; c.fillRect(x, y + head, wide, src.height)
    c.drawImage(src.canvas, 0, 0, wide, src.height, x, y + head, wide, src.height)
  } } finally { src.close() }
  return { content: [picture(sheet), ...(p.background.type === 'transparent' ? [{ type: 'text', text: 'The background is transparent, shown in gray.' }] : [])] }
}

async function getBeats(a: Args) {
  const p = project(), from = (a.from as number) ?? 0, to = (a.to as number) ?? p.duration, inside = (t: number) => t >= from - 0.001 && t <= to + 0.001
  if (a.detect) {
    await loadTrack(p)
    const at = trackOf(p), m = at && audioMono(at.asset), b = at && audioBuffer(at.asset)
    if (!at || !m || !b) throw new Error('The project has no music. Add it with add_files.')
    const found = detectBeats(m, b.sampleRate).map((t) => t - at.trim + at.start).filter((t) => t >= 0), tempo = estimateTempo(found), hits = found.filter(inside)
    return text({ tempo: tempo && { bpm: tempo.bpm, firstBeat: r2(tempo.at) }, beats: hits.slice(0, 600).map((t) => Math.round(t * 1000) / 1000), ...(hits.length > 600 && { more: 'Ask again with from and to.' }), hint: tempo ? 'To use it: set_project beat {parts:[{bpm, at}]}.' : 'No steady tempo found.' })
  }
  if (!p.tempo && !p.markers.length) throw new Error('The project has no beat and no markers. Set "beat" with set_project, or use detect if there is music.')
  const steps = p.tempo ? stepsIn(p.tempo, p.duration).filter((s) => s.hit && inside(s.t)) : [], markers = p.markers.filter(inside)
  return text({ ...(p.tempo && { beats: steps.slice(0, 600).map((s) => (s.level === 0 ? `${r2(s.t)} bar ${s.bar}` : Math.round(s.t * 1000) / 1000)) }), ...(steps.length > 600 && { more: 'Ask again with from and to.' }), ...(markers.length && { markers: markers.slice(0, 600).map((t) => Math.round(t * 1000) / 1000) }) })
}

const LANGUAGES: Record<string, string> = { ko: 'Korean', en: 'English', ja: 'Japanese', zh: 'Chinese', yue: 'Cantonese' }
async function listenToMusic(a: Args) {
  if (a.cancel) { await desktop!.listenStop(); return text('Stopped.') }
  const at = trackOf(project())
  if (!at) throw new Error('The project has no music and no clips with sound. Add them with add_files.')
  await loadTrack(project())
  // The time of a program for one answer is short, so it asks again until all is done.
  const work = hear(at.asset, String(a.language ?? 'auto').toLowerCase(), a.again === true && !isHearing()), wait = Symbol()
  say('AI: listening to the music')
  const r = await Promise.race([work, new Promise<typeof wait>((ok) => setTimeout(() => ok(wait), 25000))])
  if (typeof r === 'symbol') { const { busy } = await desktop!.listenState(); return text(busy ? `Not finished. ${STEPS[busy.step]}${busy.step === 'ask' ? '' : `: ${Math.round(busy.done * 100)}%`}. Call listen_to_music again${busy.step === 'ask' ? ' after telling the user' : ''}.` : 'Almost finished. Call listen_to_music again.') }
  const p = project(), track = trackOf(p)
  if (!track || track.asset !== at.asset) throw new Error('The music was changed meanwhile. Call listen_to_music again.')
  const move = track.start - track.trim, mono = audioMono(track.asset)!, rate = audioBuffer(track.asset)!.sampleRate, seen = r.filter((x) => x.end + move > 0)
  const line = (x: Phrase) => {
    // A time in the middle, after a short pause, helps to find the lines.
    const words = x.tokens.map(([s, t], i) => (i && t - x.tokens[i - 1][1] >= 0.8 ? ` [${r2(t + move)}]${s}` : s)).join('').trim()
    return `${r2(x.start + move)}-${r2(x.end + move)} (${x.language}) ${words}${x.better ? `\n    second hearing: ${x.better}` : ''}`
  }
  say(`AI: ${seen.length} phrases heard`)
  return text(lines(seen.length ? `Heard, in seconds of the project (${r2(p.duration)} s long):` : 'Nobody sings or speaks in this music, or it could not be understood.', ...seen.map(line),
    `Loudness of every second from ${r2(move)} s, 0-9: ${loudness(mono, rate)}`,
    !!seen.length && `Words can be misheard${seen.some((x) => x.better) ? '. The second hearing understands words better, the first one has the times' : ''}. Correct them, then call set_lyrics with all lines in order; it finds the times.`,
    seen.some((x) => !LANGUAGES[x.language] && !x.better) && 'This language is understood only with the larger download: File > Connect an AI > Listening to music.'))
}

async function setLyrics(a: Args) {
  const given = (a.lines as (string | { text: string; start?: number; end?: number })[]).map((l) => (typeof l === 'string' ? { text: l } : l)) as { text: string; start?: number; end?: number }[], p0 = project(), track = trackOf(p0)
  if (given.some((l) => !l.text.trim())) throw new Error('A line is empty.')
  const phrases = track && wordsOf(track.asset), move = track ? track.start - track.trim : 0, free = given.some((l) => l.start === undefined)
  if (free && !track) throw new Error('The project has no music, so every line needs a start.')
  if (free && !phrases) throw new Error('Call listen_to_music first and wait until it is finished, or give every line a start.')
  const heardAt = phrases ? placeLines(given.map((l) => l.text), phrases) : null
  const spots: Placed[] = given.map((l, i) => {
    const h = heardAt?.[i], start = l.start ?? h!.start + move, sung = h && h.end + move, end = l.end ?? (sung && sung > start + 0.1 ? sung : l.start !== undefined && given[i + 1]?.start !== undefined ? given[i + 1].start! : start + (h ? h.end - h.start : 3))
    if (end <= start) throw new Error(`Line ${i + 1}: the end must be after the start.`)
    const own = l.start !== undefined || l.end !== undefined, parts = l.text.split(/\s+/).filter(Boolean)
    // A line with a time of its own takes the rhythm of its words along.
    const from = h ? h.start : 0, k = h ? (end - start) / (h.end - h.start) : 0
    return { start, end, sure: own ? 1 : h!.sure, words: h ? h.words.map((w) => ({ text: w.text, start: start + (w.start - from) * k, end: start + (w.end - from) * k })) : parts.map((w, q) => ({ text: w, start: start + ((end - start) * q) / parts.length, end: start + ((end - start) * (q + 1)) / parts.length })) }
  })
  const lead = (a.lead as number) ?? 0.05, hold = (a.hold as number) ?? 0.4, units = a.split === 'word' ? spots.flatMap((s, line) => s.words.map((w) => ({ ...w, line }))) : spots.map((s, line) => ({ text: given[line].text, start: s.start, end: s.end, line }))
  if (units.length > 1500) throw new Error('These are more than 1500 layers. Use split "line".')
  const old = a.replace === false ? [] : p0.layers.filter((l) => l.name === 'Lyrics' && !l.locked), style = (a.style ?? {}) as LayerChange, korean = /[\uac00-\ud7a3]/.test(given.map((l) => l.text).join('')), row = uid(), late = units.filter((u) => u.start - lead >= p0.duration).length
  const shown = units.filter((u) => u.end > 0 && u.start - lead < p0.duration), size = Math.round(Math.min(p0.width, p0.height) * 0.1)
  if (!shown.length) throw new Error(`All lines lie outside of the project, which is ${r2(p0.duration)} s long. Make it longer with set_project.`)
  const make = (p: Project) => {
    const base = { ...p, layers: p.layers.filter((l) => !old.some((o) => o.id === l.id)) }
    return changeLayers(base, shown.map((u, i) => {
      const start = Math.max(0, u.start - lead), next = shown[i + 1] ? Math.max(0, shown[i + 1].start - lead) : Infinity
      return { type: 'text', name: 'Lyrics', row, font: korean ? 'Black Han Sans' : 'Archivo Black', weight: 400, size, in: a.split === 'word' ? 'pop' : 'up', ...style, text: u.text, start, end: Math.max(start + 0.05, Math.min(u.end + hold, next, p.duration)) } as LayerChange
    }))
  }
  await loadFonts(make(project()).project)
  const o = make(project())
  // Lines wider than the picture are broken in two.
  const wide = new Set<string>(), layers = o.project.layers.map((l) => {
    if (l.type !== 'text' || l.row !== row || l.path || l.text.includes('\n')) return l
    if (sizeOf(l).w <= o.project.width * 0.92) return l
    const t = { ...l, text: halve(l.text) }
    if (sizeOf(t).w > o.project.width * 0.98) wide.add(l.text)
    return t
  })
  change({ ...o.project, layers })
  select(get().selected.filter((i) => layers.some((l) => l.id === i)))
  say(`AI: lyrics added, ${given.length} ${given.length === 1 ? 'line' : 'lines'}`)
  const notes = await remarks({ ...project(), layers: project().layers.filter((l) => l.id === o.ids[0]) }, [o.ids[0]]), unsure = spots.filter((s) => s.sure < 0.5).length
  return text(lines(`${o.ids.length} layers in one row${old.length ? `, instead of ${old.length} old ones` : ''}. Times in seconds:`, ...spots.map((s, i) => `${r2(s.start)}-${r2(s.end)} ${given[i].text}${s.sure < 0.25 ? ' (NOT HEARD, time is a guess)' : s.sure < 0.5 ? ' (unsure)' : ''}`),
    a.split === 'word' ? 'Every word is a layer of its own.' : `Ids in order: ${o.ids.join(' ')}`,
    !!unsure && `Note: ${unsure} ${unsure === 1 ? 'line is' : 'lines are'} unsure. Check the words, or give these lines a start.`, !!late && `Note: ${late} texts come after the end of the project and were left out.`, !!wide.size && `Note: ${wide.size} lines are wider than the canvas, for example "${[...wide][0]}". Use a smaller size or shorter lines.`, ...notes.filter((n) => !/beyond/.test(n)).map((n) => `Note: ${n}`), ...[...new Set(o.notes)].map((n) => `Note: ${n}`)))
}

async function syncLyrics(a: Args) {
  const track = trackOf(project())
  if (!track) throw new Error('The project has no music. Add it with add_files.')
  const phrases = wordsOf(track.asset)
  if (!phrases) throw new Error('Call listen_to_music first and wait until it is finished.')
  // Texts are measured, to see which ones are next to each other.
  await loadFonts(project())
  const split = a.split as 'line' | 'word' | undefined, p = project(), o = retime(p, { ids: a.layers as string[] | undefined, phrases, move: track.start - track.trim, split, place: (a.place as 'layer' | 'block') ?? (split === 'word' ? 'block' : 'layer'), lead: (a.lead as number) ?? 0.05, hold: (a.hold as number) ?? 0.4 })
  if (!o.done.length) throw new Error('These texts are sung before the project begins. Change the start of the music with set_project.')
  change(o.project)
  select(get().selected.filter((i) => o.project.layers.some((l) => l.id === i)))
  say(`AI: ${o.done.length} ${o.done.length === 1 ? 'text' : 'texts'} moved into time`)
  const unsure = o.done.filter((d) => d.sure < 0.5).length, late = o.done.filter((d) => d.end > p.duration + 0.01).length
  return text(lines(`${o.done.length} ${o.done.length === 1 ? 'layer' : 'layers'} in time. Seconds of the project:`, ...o.done.map((d) => `${d.id} ${r2(d.start)}-${r2(d.end)} ${d.text.replace(/\n/g, ' / ')}${d.sure < 0.25 ? ' (NOT HEARD, time is a guess)' : d.sure < 0.5 ? ' (unsure)' : ''}`),
    !!o.left.length && `Not heard in the music, left as they are: ${o.left.map((l) => `${l.id} "${l.text.replace(/\n/g, ' / ').slice(0, 60)}"`).join(', ')}`,
    !!unsure && `Note: ${unsure} unsure. Compare the words with what was heard, or set start and end with set_layers.`, !!late && `Note: ${late} end after the end of the project (${r2(p.duration)} s). Make it longer with set_project.`))
}

async function addFiles(a: Args) {
  const out: string[] = [], pictures: Record<string, Asset> = {}
  // All are read first, so that a wrong path changes nothing.
  const files = await Promise.all((a.paths as string[]).map(async (path) => { const f = await desktop!.aiFile(path, a.sounds === 'clips'); return Object.assign(new File(f.data ? [f.data] : [], f.name, { type: f.type }), { video: f.video }) }))
  const clips = a.sounds === 'clips'
  if (!clips && files.filter((f) => f.type.startsWith('audio/')).length > 1) throw new Error('A project has one music file. Give only one, or use sounds "clips".')
  for (const f of files) {
    if (f.video) {
      const { fps, ...asset } = await readClip(f.name, null, f.video), id = uid()
      pictures[id] = asset
      out.push(`${f.name}: ${asset.w ? `video, asset "${id}", ${asset.w} x ${asset.h} px, ${Math.round((fps ?? 0) * 100) / 100} frames per second` : `sound clip, asset "${id}"`}, ${r2(asset.length!)} s, ${asset.sound ? 'with' : 'without'} sound`)
    } else if (f.type.startsWith('image/')) {
      const data = await readDataUrl(f), img = await decodeImage(data), id = uid()
      pictures[id] = { name: f.name, kind: 'image', data }
      out.push(`${f.name}: image, asset "${id}", ${img.naturalWidth || 400} x ${img.naturalHeight || 400} px`)
    } else if (f.type.startsWith('audio/')) {
      const before = project().audio
      await importAudio(f)
      out.push(`${f.name}: ${before ? 'now the music of the project instead of the old one' : 'music'}, ${r2(audioBuffer(project().audio!.asset)?.duration ?? 0)} s. The project is ${r2(project().duration)} s long.`)
    } else out.push(`${f.name}: font "${await importFont(f, false)}"`)
  }
  if (Object.keys(pictures).length) { update((p) => ({ ...p, assets: { ...p.assets, ...pictures } })); await loadAssets(project()) }
  say(`AI: ${files.length} ${files.length === 1 ? 'file' : 'files'} added`)
  return text(lines(...out))
}

interface Job { stop: AbortController; done: number; path: string | null; error: string | null; name: string }
let job: Job | null = null
const warn = (e: BeforeUnloadEvent) => e.preventDefault()
async function exportVideo(a: Args) {
  if (job && !job.path && !job.error) throw new Error('An export is running. Ask export_status, or stop it there with cancel.')
  const p = project(), format = ((a.format as string) ?? 'mp4') as FfFormat, o = { height: (a.height as number) ?? 1080, fps: (a.fps as number) ?? p.fps, motionBlur: a.motionBlur ? 8 : 1 }, size = outputSize(p, o.height)
  if (!p.layers.length) throw new Error('The project is empty.')
  if (size.width > 8192 || size.height > 8192) throw new Error('This is larger than 8192 pixels. Choose a smaller height.')
  const to = await desktop!.aiTarget(fileName(p.name), format === 'png' ? null : EXT[format])
  const mine: Job = job = { stop: new AbortController(), done: 0, path: null, error: null, name: to.name }
  addEventListener('beforeunload', warn)
  say(`AI: exporting ${to.name}`)
  void encodeNative(p, format, o, { file: to.file ?? undefined, folder: to.folder ?? undefined, name: to.name }, { signal: mine.stop.signal, progress: (d) => { mine.done = d } })
    .then((path) => { mine.path = path; say(`AI: exported ${path}`) }, (e) => { mine.error = e instanceof DOMException && e.name === 'AbortError' ? 'The export was stopped.' : e.message; say(`AI: ${mine.error}`, true) })
    .finally(() => removeEventListener('beforeunload', warn))
  return text(`Export started: ${to.name}, ${size.width} x ${size.height}, ${Math.round(p.duration * o.fps)} frames. Ask export_status for the progress. Later changes to the project do not affect it.`)
}
function exportStatus(a: Args) {
  if (!job) return text('No export was started.')
  if (job.error) throw new Error(job.error)
  if (job.path) return text(`Finished: ${job.path}`)
  if (a.cancel) { job.stop.abort(); return text('Stopping the export.') }
  return text(`${Math.round(job.done * 100)}% of ${job.name}`)
}

async function checkProject() {
  const p = project()
  if (!p.layers.length) throw new Error('The project is empty.')
  await prepare(p)
  const found = [...review(p), ...(await faint(p)), ...(await remarks(p, p.layers.map((l) => l.id))).filter((x) => x.startsWith('Font'))]
  const ideas = taste(p)
  return text(lines(found.length ? `${found.length} ${found.length === 1 ? 'mistake' : 'mistakes'}, unless they are on purpose:` : 'No mistakes found.', ...found.slice(0, 40).map((f) => `- ${f}`), found.length > 40 && `and ${found.length - 40} more`,
    !!ideas.length && 'What could look better:', ...ideas.map((f) => `- ${f}`), 'Look at the motion with show_frames too.'))
}
function editTheClips(a: Args) {
  const { project: p, lines: done, rows } = editClips(project(), a.steps as ClipStep[], uid)
  change(p)
  select(get().selected.filter((i) => p.layers.some((l) => l.id === i)))
  say(`AI: ${done.length} ${done.length === 1 ? 'cut' : 'cuts'} made`)
  return text(lines(...done, 'The rows now:', ...p.layers.filter((l) => rows.includes(l.row)).sort((x, y) => x.start - y.start).map((l) => `${l.id} "${l.name}" ${r2(l.start)}-${r2(l.end)} s${l.type === 'video' ? `, file from ${r2(l.trim)} s at speed ${r2(l.speed)}` : ''}`), `The project is ${r2(p.duration)} s long.`))
}
async function arrange(a: Args) {
  // Sizes of texts are right only when their fonts are there.
  await loadFonts(project())
  const before = project(), { project: p, ids, notes } = arrangeLayers(before, a as unknown as Arrange, uid)
  change(p)
  say(`AI: ${ids.length} ${ids.length === 1 ? 'layer' : 'layers'} ${a.copy ? 'copied' : 'arranged'}`)
  const mine = ids.map((id) => p.layers.find((l) => l.id === id)!), b = around(mine.map(restBounds)), W = p.width / 2, H = p.height / 2
  const over = Math.max(-W - b.x0, b.x1 - W, -H - b.y0, b.y1 - H)
  return text(lines(`The group is ${Math.round(b.x1 - b.x0)} x ${Math.round(b.y1 - b.y0)} px, from ${Math.round(b.x0)}, ${Math.round(b.y0)} to ${Math.round(b.x1)}, ${Math.round(b.y1)}.`, ...mine.map((l) => `${l.id} "${l.name}" ${r2(l.start)}-${r2(l.end)} s at ${r2(l.props.x)}, ${r2(l.props.y)}`), over > 1 && !flies(p) && `Note: it reaches ${Math.round(over)} px beyond the canvas. "fitWidth": 0.9 makes it fit.`, ...notes.map((n) => `Note: ${n}`)))
}
function addTransition(a: Args) {
  const p = project(), kind = a.kind as CoverKind, time = a.time as number
  if (time > p.duration) throw new Error(`The project is only ${r2(p.duration)} s long.`)
  const colors = (a.colors as string[]) ?? (kind === 'flash' ? ['#ffffff'] : ['#ffffff', p.background.color === '#ffffff' ? '#111111' : p.background.color]), { project: next, layers } = addCover(p, { kind, time, duration: (a.duration as number) ?? (kind === 'flash' ? 0.5 : 1), colors, angle: (a.angle as number) ?? 0, shape: (a.shape as 'ellipse') ?? 'ellipse' })
  change(next)
  say('AI: transition added')
  const over = p.layers.filter((l) => l.visible && l.start < time - 0.05 && l.end > time + 0.05)
  return text(lines(`The canvas is covered at ${r2(time)} s (from ${r2(layers[0].start)} to ${r2(Math.max(...layers.map((l) => l.end)))} s). Layers: ${layers.map((l) => l.id).join(' ')}`, !!over.length && `Note: these layers go on behind it: ${over.slice(0, 20).map((l) => `${l.id} "${l.name}"`).join(', ')}. End them at ${r2(time)} s if they belong to the old scene.`))
}
function showGraph(a: Args) {
  if (a.eases) return { content: [picture(drawGraphs((a.eases as string[]).map((e) => { const f = easing(e); return { name: e, from: 0, to: 1, at: f, keys: [] } })))] }
  if (!a.layer) throw new Error('Give "layer" (an id or "camera") or "eases".')
  const p = project(), l = a.layer === 'camera' ? null : p.layers.find((x) => x.id === a.layer), it = (l ?? p.camera) as Animated<string>
  if (a.layer !== 'camera' && !l) throw new Error(`There is no layer with the id "${a.layer}".`)
  const long = l ? l.end - l.start : p.duration, names = (a.properties as string[]) ?? Object.keys(it.tracks).filter((k) => it.tracks[k]?.length && !isColorPath(k)).slice(0, 8)
  const graphs = names.map((k): Graph => { const keys = it.tracks[k] ?? []; if (isColorPath(k)) throw new Error(`"${k}" is a color, which has no graph.`); if (!keys.length && !(k in it.props)) throw new Error(`"${k}" has no keyframes.`); return { name: k, from: 0, to: long, at: (t) => (keys.length ? evalTrack(keys, t) : it.props[k]), keys } })
  if (l) for (const k of ['in', 'out'] as const) { const s = l[k]; if (s && !a.properties) graphs.push({ name: `${k}: ${s.preset}, ${s.ease} (0 hidden, 1 at rest)`, from: 0, to: s.duration, at: (t) => { const q = t / s.duration; return easing(s.ease)(k === 'in' ? q : 1 - q) }, keys: [] }) }
  if (!graphs.length) throw new Error('Nothing here has keyframes. Name "properties" or look at "eases".')
  return { content: [picture(drawGraphs(graphs)), { type: 'text', text: l ? 'Times count from the start of the layer.' : 'Times of the project.' }] }
}

const TOOLS: Record<string, (a: Args) => unknown> = {
  check_project: checkProject,
  show_graph: showGraph,
  edit_clips: editTheClips,
  arrange_layers: arrange,
  add_transition: addTransition,
  get_reference: async (a) => text(AI_GUIDE[a.topic as string]({ own: [...new Set([...library().fonts.map((f) => f.name), ...Object.values(project().assets).filter((x) => x.kind === 'font').map((x) => x.name)])], builtin: [...LATIN_FONTS, ...KOREAN_FONTS], system: a.topic === 'fonts' ? await systemFonts() : [] })),
  get_project: async (a) => {
    const p = project(), ids = a.layers as string[] | undefined
    if (ids?.length) return text(ids.map((id) => { const l = p.layers.find((x) => x.id === id); if (!l) throw new Error(`There is no layer with the id "${id}".`); return describeLayer(p, l) }))
    await loadFonts(p)
    return text({ ...describeProject(p), playhead: r2(now()), selected: get().selected, layers: listLayers(p, sizeOf) })
  },
  show_frames: showFrames,
  new_project: async (a) => {
    const { template, ...rest } = a, t = TEMPLATES.find((x) => x.id === (template ?? 'blank'))!, { project: p, notes } = changeProject(t.make(), rest)
    if (!(await replaceProject(() => p, 0, `AI: ${p.name} started`))) throw new Error('The user kept the open project. Ask what to do.')
    return text(lines(`New project "${p.name}", ${p.width} x ${p.height}, ${r2(p.duration)} s, ${p.layers.length} layers.`, ...notes.map((n) => `Note: ${n}`)))
  },
  set_project: (a) => {
    const { project: p, notes } = changeProject(project(), a)
    change(p)
    if (now() > p.duration) seek(p.duration)
    say('AI: project settings changed')
    return text(lines(`Done. ${p.width} x ${p.height}, ${p.fps} frames per second, ${r2(p.duration)} s.`, ...notes.map((n) => `Note: ${n}`)))
  },
  get_beats: getBeats,
  listen_to_music: listenToMusic,
  set_lyrics: setLyrics,
  sync_lyrics: syncLyrics,
  set_layers: setLayers,
  delete_layers: (a) => {
    const ids = a.ids as string[]
    change(dropLayers(project(), ids))
    select(get().selected.filter((i) => !ids.includes(i)))
    say(`AI: ${ids.length} ${ids.length === 1 ? 'layer' : 'layers'} deleted`)
    return text(`Deleted. ${project().layers.length} layers are left.`)
  },
  set_camera: async (a) => {
    await loadFonts(project())
    const { project: p, notes } = changeCamera(project(), a)
    change(p)
    say('AI: camera changed')
    return text(lines(JSON.stringify(describeProject(p).camera), ...notes.map((n) => `Note: ${n}`)))
  },
  add_files: addFiles,
  undo: (a) => {
    const n = (a.steps as number) ?? 1
    let done = 0
    for (; done < n && (a.redo ? get().future : get().past).length; done++) (a.redo ? redo : undo)()
    if (!done) throw new Error(`There is nothing to ${a.redo ? 'redo' : 'undo'}.`)
    say(`AI: ${done} ${done === 1 ? 'step' : 'steps'} ${a.redo ? 'redone' : 'undone'}`)
    return text(`${done} ${done === 1 ? 'step' : 'steps'} ${a.redo ? 'redone' : 'undone'}. ${project().layers.length} layers.`)
  },
  play: (a) => {
    if (typeof a.time === 'number') seek(Math.min(a.time, project().duration))
    if (a.play === true && !isPlaying()) toggle()
    if (a.play === false) pause()
    return text(`${isPlaying() ? 'Playing from' : 'At'} ${r2(now())} s.`)
  },
  list_projects: async (a) => {
    const q = String(a.search ?? '').normalize('NFC').toLowerCase(), all = (await desktop!.libraryProjects('')).filter((r) => r.normalize('NFC').toLowerCase().includes(q))
    return text(all.length ? all.join('\n') : 'No projects found.')
  },
  open_project: async (a) => {
    if (!(await openFromLibrary(a.project as string))) throw new Error('The user kept the open project. Ask what to do.')
    return text(`"${project().name}" is open.`)
  },
  save_project: async () => { if (!(await save())) throw new Error('The project could not be saved. The window of Kinetype shows why.'); return text(`"${project().name}" is saved.`) },
  export_video: exportVideo,
  export_status: exportStatus,
}
export function startAi() {
  desktop?.onAi(async (name, args) => {
    if (!Object.hasOwn(TOOLS, name)) throw new Error(`Unknown tool: ${name}`)
    const out = await TOOLS[name](args)
    if (state) set({ ...state, used: { name, time: Date.now() } })
    return out
  })
  void refreshAi().catch(fail)
}
