import { useEffect, useMemo, useRef, useState } from 'react'
import { pickText, say } from '../actions'
import { parseLyrics, timeCues, type Cue } from '../engine/lyrics'
import { IN_OUT, makeAnim, makeLoop } from '../engine/presets'
import { makeText, uid } from '../engine/project'
import type { TextLayer } from '../engine/types'
import { now, pause, play, seek } from '../player'
import { addLayers, get, project } from '../store'
import { Check, Dialog, Pick } from './fields'

export function LyricsDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [motion, setMotion] = useState('up')
  const [karaoke, setKaraoke] = useState(true)
  const [taps, setTaps] = useState<number[] | null>(null)
  const cues = useMemo(() => parseLyrics(text), [text])
  const timed = cues.some((c) => c.start !== null)
  // The first selected text layer sets the look of all lines.
  const model = get().project.layers.find((l): l is TextLayer => l.type === 'text' && get().selected.includes(l.id))
  const tapping = taps !== null, state = useRef({ cues, taps })
  state.current = { cues, taps }

  const create = (list: Cue[]) => {
    const p = project(), row = uid(), look: Partial<TextLayer> = model
      ? { font: model.font, size: model.size, weight: model.weight, italic: model.italic, align: model.align, lineHeight: model.lineHeight, fill: model.fill, stroke: model.stroke, strokeWidth: model.strokeWidth, shadow: model.shadow, blend: model.blend, path: model.path, accent: model.accent, code: model.code, props: model.props }
      : { font: /[\uac00-\ud7a3]/.test(text) ? 'Black Han Sans' : 'Archivo Black', weight: 400, size: Math.round(Math.min(p.width, p.height) * 0.1) }
    addLayers(timeCues(list, p.duration).map((c) => makeText(c.text, { ...look, name: 'Lyrics', row, start: c.start, end: c.end, in: motion ? makeAnim(motion) : null, loop: karaoke ? makeLoop('karaoke') : null })))
    say(`${list.length} lyric lines added and selected. Style changes apply to all of them.`)
    onClose()
  }
  const finish = () => {
    pause()
    const { cues, taps } = state.current
    if (taps?.length) create(cues.slice(0, taps.length).map((c, i) => ({ text: c.text, start: taps[i], end: taps[i + 1] ?? Math.min(project().duration, taps[i] + 4) })))
    else setTaps(null)
  }
  const tap = () => {
    const { cues, taps } = state.current
    if (!taps || taps.length >= cues.length) { finish(); return }
    setTaps([...taps, now()])
  }
  useEffect(() => {
    if (!tapping) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) tap() }
      if (e.code === 'Backspace') { const t = state.current.taps!; if (t.length) { setTaps(t.slice(0, -1)); seek(Math.max(0, (t.at(-2) ?? 0))) } }
      if (e.code === 'Enter') { e.preventDefault(); finish() }
    }
    addEventListener('keydown', down)
    return () => { removeEventListener('keydown', down); pause() }
  }, [tapping])

  if (tapping) {
    const i = taps.length
    return (
      <Dialog title="Tap along" onClose={() => setTaps(null)}>
        <div className="tapbox">
          <p className="was">{cues[i - 1]?.text ?? ' '}</p>
          <p className="next">{cues[i]?.text ?? 'All lines are timed'}</p>
          <p className="was">{cues[i + 1]?.text ?? ' '}</p>
          <button type="button" className="dbtn tap" autoFocus onKeyDown={(e) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault() }} onPointerDown={tap}>{i < cues.length ? 'Tap when this line starts' : 'Finish'}</button>
          <p className="note"><kbd>Space</kbd> line starts · <kbd>Backspace</kbd> one line back · <kbd>Enter</kbd> finish · {i} of {cues.length}</p>
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog title="Lyrics" onClose={onClose}>
      <div className="dbody">
        <textarea rows={11} autoFocus aria-label="Lyrics" placeholder={'One line of the song per line.\nLRC and SRT files keep their times.'} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row"><button type="button" onClick={async () => { const t = await pickText('.lrc,.srt,.txt'); if (t) setText(t) }}>Open LRC, SRT or TXT</button>
          <span>{cues.length ? `${cues.length} lines, ${timed ? 'with times' : 'without times'}` : ''}</span></div>
        <div className="grid">
          <Pick label="Entrance" value={motion} options={[['', 'None'], ...IN_OUT.map((p): [string, string] => [p.id, p.name])]} onChange={setMotion} />
          <Check label="Karaoke fill" value={karaoke} onChange={setKaraoke} />
        </div>
        <p className="note">{model ? `Lines take the look of the selected layer (${model.name}).` : 'Select a text layer first to reuse its look.'}{!project().audio && ' Add music first if you want to tap along.'}</p>
      </div>
      <div className="dfoot">
        <button type="button" className="dbtn ghost" disabled={!cues.length} onClick={() => { seek(0); setTaps([]); void play() }}>Tap to time</button>
        <button type="button" className="dbtn" disabled={!cues.length} onClick={() => create(cues)}>{timed ? 'Add with file times' : 'Add, evenly spread'}</button>
      </div>
    </Dialog>
  )
}
