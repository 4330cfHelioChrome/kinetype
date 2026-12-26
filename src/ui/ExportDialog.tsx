import { useEffect, useRef, useState } from 'react'
import { fail, pickText, say, useUi } from '../actions'
import { desktop, type FfFormat } from '../desktop'
import { fillTemplate, parseCsv, placeholders } from '../engine/csv'
import { frameCount, outputSize } from '../export/frames'
import { emptyProject, parseProject } from '../engine/project'
import { forgetAssets } from '../media'
import { encodeNative, EXT } from '../export/native'
import { download, encodeGif, encodePng, encodeVideo, fileName } from '../export/web'
import { now } from '../player'
import { project, useStore } from '../store'
import { Check, Dialog, Pick } from './fields'

type Format = FfFormat | 'gif' | 'still'
const FORMATS: [Format, string, string][] = desktop
  ? [['mp4', 'MP4 (H.264)', 'For YouTube, Instagram and everything else.'], ['prores', 'MOV (ProRes 4444)', 'For video editors. Keeps transparency. Large files.'], ['webm', 'WebM (VP9)', 'For websites. Keeps transparency.'],
    ['png', 'PNG sequence', 'One image per frame, in a folder. Keeps transparency.'], ['gif', 'GIF', 'Short loops. 256 colors, no sound.'], ['still', 'PNG image', 'The frame at the playhead.']]
  : [['mp4', 'MP4', 'For YouTube, Instagram and everything else.'], ['webm', 'WebM', 'For websites. Keeps transparency.'], ['gif', 'GIF', 'Short loops. 256 colors, no sound.'], ['still', 'PNG image', 'The frame at the playhead.']]

const BLANK = emptyProject()

export function ExportDialog({ onClose }: { onClose: () => void }) {
  /** Projects of the library, instead of the open one. */
  const { batch } = useUi(), opened = useStore((s) => s.project), p = batch ? BLANK : opened
  const [format, setFormat] = useState<Format>('mp4')
  const [size, setSize] = useState(String(Math.min(p.width, p.height) >= 1080 ? 1080 : 720))
  const [fps, setFps] = useState(batch ? 'own' : String(p.fps))
  const [blur, setBlur] = useState(false)
  const [rows, setRows] = useState<Record<string, string>[] | null>(null)
  const [run, setRun] = useState<{ done: number; label: string } | null>(null)
  const [result, setResult] = useState<{ text: string; path?: string; bad?: boolean } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const fields = placeholders(p), formats = batch ? FORMATS.filter(([f]) => f !== 'gif' && f !== 'still') : FORMATS, video = format !== 'gif' && format !== 'still'
  const o = { height: Number(size), fps: format === 'gif' ? Math.min(50, Number(fps)) : Number(fps), motionBlur: desktop && blur ? 8 : 1 }
  const out = outputSize(p, o.height)

  useEffect(() => {
    if (!run) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [!run])
  useEffect(() => () => abort.current?.abort(), [])

  async function start() {
    const ac = new AbortController(), t0 = performance.now(), name = fileName(p.name)
    let last = 0
    const jobFor = (i: number, n: number) => ({
      signal: ac.signal,
      progress: (d: number) => {
        if (performance.now() - last < 100 && d < 1) return
        last = performance.now()
        const all = (i + d) / n, left = ((last - t0) / 1000 / all) * (1 - all)
        setRun({ done: all, label: `${n > 1 ? `Video ${i + 1} of ${n}. ` : ''}${Math.round(all * 100)}%${last - t0 > 2000 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.ceil(left)} s`} left` : ''}` })
      },
    })
    abort.current = ac
    setResult(null)
    try {
      if (batch) { await exportBatch(batch, format as FfFormat, jobFor); return }
      if (format === 'still') { download(await encodePng(p, now(), o.height), `${name}.png`); setResult({ text: 'Image saved.' }); return }
      if (format === 'gif') { setRun({ done: 0, label: 'Preparing' }); download(await encodeGif(p, o, jobFor(0, 1)), `${name}.gif`); setResult({ text: 'GIF saved.' }); return }
      if (desktop) {
        if (rows || format === 'png') {
          const folder = await desktop.pickFolder()
          if (!folder) return
          setRun({ done: 0, label: 'Preparing' })
          const list = rows ?? [{}]
          let path = folder
          for (let i = 0; i < list.length; i++) {
            const label = rows ? `${String(i + 1).padStart(3, '0')} ${Object.values(list[i])[0] ?? ''}` : name
            path = await encodeNative(fillTemplate(p, list[i]), format, o, { folder, name: fileName(label) }, jobFor(i, list.length))
          }
          setResult({ text: rows ? `${list.length} videos saved.` : 'Images saved.', path })
        } else {
          const file = await desktop.pickFile(name, EXT[format])
          if (!file) return
          setRun({ done: 0, label: 'Preparing' })
          setResult({ text: 'Video saved.', path: await encodeNative(p, format, o, { file, name }, jobFor(0, 1)) })
        }
        return
      }
      setRun({ done: 0, label: 'Preparing' })
      const { blob, note } = await encodeVideo(p, format as 'mp4' | 'webm', o, jobFor(0, 1))
      download(blob, `${name}.${format}`)
      setResult({ text: `Video saved (${(blob.size / 1e6).toFixed(1)} MB). ${note}` })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setResult({ text: 'Export cancelled.' })
      else setResult({ text: e instanceof Error ? e.message : String(e), bad: true })
    } finally { setRun(null); abort.current = null }
  }
  async function exportBatch({ from, projects }: NonNullable<typeof batch>, f: FfFormat, jobFor: (i: number, n: number) => { signal: AbortSignal; progress: (d: number) => void }) {
    const folder = await desktop!.pickFolder()
    if (!folder) return
    setRun({ done: 0, label: 'Preparing' })
    const failed: string[] = []
    let path = folder
    for (const [i, rel] of projects.entries()) {
      try {
        const q = parseProject((await desktop!.libraryRead(rel)).text), parts = (from ? rel.slice(from.length + 1) : rel).split('/'), title = fileName(parts.pop()!.replace(/\.kinetype$/i, ''))
        try { path = await encodeNative(q, f, { ...o, fps: fps === 'own' ? q.fps : o.fps }, { folder, sub: parts.join('/'), name: title }, jobFor(i, projects.length)) } finally { forgetAssets(q, project()) }
      } catch (e) {
        // One damaged project does not stop the others.
        if (e instanceof DOMException && e.name === 'AbortError') throw e
        failed.push(`${rel.replace(/\.kinetype$/i, '')} (${e instanceof Error ? e.message : e})`)
      }
    }
    const done = projects.length - failed.length
    setResult({ text: `${done} ${done === 1 ? 'project' : 'projects'} exported.${failed.length ? ` Not exported: ${failed.join(', ')}` : ''}`, path: done ? path : undefined, bad: failed.length > 0 })
  }
  async function csv() {
    const text = await pickText('.csv,text/csv')
    if (!text) return
    const r = parseCsv(text)
    if (!r.length) { fail('The CSV file has no rows.'); return }
    setRows(r)
    say(`${r.length} rows read.`)
  }
  const sizes = (desktop ? [720, 1080, 1440, 2160] : [480, 720, 1080]).map((s): [string, string] => { const d = outputSize(p, s); const n = s === 2160 ? '4K' : `${s}p`; return [String(s), batch ? n : `${n} · ${d.width} × ${d.height}`] })
  return (
    <Dialog title={batch ? (batch.projects.length > 1 ? `Export ${batch.projects.length} projects` : `Export ${batch.name}`) : 'Export'} onClose={onClose} busy={!!run}>
      <div className="dbody">
        <div className="fmts" role="radiogroup" aria-label="Format">
          {formats.map(([id, name, note]) => <button type="button" role="radio" key={id} aria-checked={format === id} disabled={!!run} onClick={() => { setFormat(id); if (id === 'gif') { setSize('480'); setFps('25') } else if (format === 'gif') { setSize('1080'); setFps(String(p.fps)) } }}><b>{name}</b><span>{note}</span></button>)}
        </div>
        <div className="grid">
          <Pick label="Resolution" value={size} onChange={setSize} options={format === 'gif' && desktop ? [['480', `480p · ${outputSize(p, 480).width} × ${outputSize(p, 480).height}`], ...sizes] : sizes} />
          {format !== 'still' && <Pick label="Frames per second" value={fps} onChange={setFps} options={[...(batch ? [['own', 'As in the project'] as [string, string]] : []), ...['12', '24', '25', '30', '50', '60'].map((f): [string, string] => [f, f])]} />}
          {desktop && format !== 'still' && <Check label="Motion blur (8× slower)" value={blur} onChange={setBlur} />}
        </div>
        {desktop && video && !batch && (
          <div className="batch">
            <h4>Batch from a CSV file</h4>
            <p className="note">{fields.length ? `Columns this project uses: ${fields.join(', ')}. Each row becomes one ${format === 'png' ? 'folder' : 'video'}.` : 'Write {{name}} in a text layer, then load a CSV file with a "name" column. Each row becomes one video.'}</p>
            <div className="row"><button type="button" disabled={!!run || !fields.length} onClick={() => void csv()}>Load CSV</button>
              {rows && <><span>{rows.length} rows{fields.some((f) => !(f in rows[0])) ? `. Missing columns: ${fields.filter((f) => !(f in rows[0])).join(', ')}` : ''}</span><button type="button" disabled={!!run} onClick={() => setRows(null)}>Clear</button></>}</div>
          </div>
        )}
        {!desktop && <p className="note">4K, ProRes, motion blur and batch export are in the <a href="./download.html" target="_blank" rel="noopener">desktop program</a>.</p>}
        {run && <div className="prog"><div style={{ width: `${run.done * 100}%` }} /></div>}
        <p className={`note live${result?.bad ? ' bad' : ''}`} role="status">{run?.label ?? result?.text ?? (batch ? `${batch.projects.length > 1 ? 'You choose a folder for the files. Folders of the library are kept in it.' : 'You choose a folder for the file.'} Keep this window open while exporting.` : format === 'still' ? `${out.width} × ${out.height}` : `${frameCount(p, o.fps)} frames, ${out.width} × ${out.height}. Keep this window open while exporting.`)}</p>
      </div>
      <div className="dfoot">
        {result?.path && desktop && <button type="button" className="dbtn ghost" onClick={() => void desktop!.reveal(result.path!)}>Show in folder</button>}
        {run ? <button type="button" className="dbtn ghost" onClick={() => abort.current?.abort()}>Cancel</button> : <button type="button" className="dbtn" onClick={() => void start()}>Export</button>}
      </div>
    </Dialog>
  )
}
