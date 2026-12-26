import { focusText, openDialog, setLeft, setPresetTab, useUi } from '../actions'
import { hideSteps, STEPS, useSteps, type StepId } from '../steps'
import { play, seek } from '../player'
import { project, select } from '../store'

const TEXT: Record<StepId, [string, string]> = {
  start: ['Choose a start', 'A template, or your own text with T.'], words: ['Write your words', 'In the text field on the right.'], motion: ['Pick a motion', 'Click a preset. It applies to the selected layer.'],
  watch: ['Watch it', 'Space plays and stops.'], export: ['Export the video', 'MP4, WebM, GIF or PNG.'],
}
function go(id: StepId) {
  const text = project().layers.find((l) => l.type === 'text')
  if (id === 'start') setLeft('templates')
  else if (id === 'words') { if (text) { select([text.id]); seek(Math.min(text.end - 0.05, text.start + 1.2)); focusText() } else setLeft('templates') }
  else if (id === 'motion') { if (text) select([text.id]); setLeft('presets'); setPresetTab('in') }
  else if (id === 'watch') { seek(0); void play() }
  else openDialog('export')
}
/** The way from nothing to a video. Each line leads to its place and is ticked off when it was done. */
export function FirstSteps() {
  const { on, done } = useSteps(), left = useUi().left
  if (!on) return null
  const next = STEPS.find((s) => !done.includes(s))
  return (
    <section className="steps5" aria-label="First steps">
      <h4>{next ? 'First steps' : 'That is all it takes'}<button type="button" className="link" title="Help > First steps brings them back" onClick={hideSteps}>{next ? 'Hide' : 'Close'}</button></h4>
      {next ? <ol>{STEPS.map((s, i) => <li key={s} className={done.includes(s) ? 'done' : s === next ? 'next' : ''}><button type="button" onClick={() => go(s)}><i>{done.includes(s) ? '✓' : i + 1}</i><span><b>{TEXT[s][0]}</b>{s === next && <em>{s === 'start' && left === 'templates' ? 'Click one below.' : TEXT[s][1]}</em>}</span></button></li>)}</ol>
        : <p className="note">Press Ctrl+F to find anything else, or look into the <a href="./guide.html" target="_blank" rel="noopener">guide</a>.</p>}
    </section>
  )
}
