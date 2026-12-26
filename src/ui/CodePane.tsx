import { useEffect, useRef, useState } from 'react'
import { applyCode, keepCode, openTab } from '../actions'
import { compile, EXAMPLES, FUNC_HELP, INPUTS, NEW_CODE, OUTPUTS, ScriptError, valueOf } from '../engine/script'
import type { CodeSpec, Layer, Unit } from '../engine/types'
import { useLibrary } from '../library'
import { endGesture, get, updateLayers, useStore } from '../store'
import { Num, Pick, Section, Seg } from './fields'
import { Icon } from './icons'

const UNITS: [Unit, string][] = [['char', 'Letter'], ['word', 'Word'], ['line', 'Line'], ['layer', 'Whole']]
const put = (o: Partial<CodeSpec>, tag = '') => updateLayers(get().selected, (l) => (l.code ? { ...l, code: { ...l.code, ...o } } : l), tag && `code${tag}`)

/** Chooses code from the workspace or the examples. */
export function CodePick({ code }: { code: CodeSpec | null }) {
  const codes = useLibrary().codes
  const saved = codes.find((c) => c.source === code?.source && c.name === code.name), example = EXAMPLES.find((e) => e.source === code?.source)
  return (
    <Pick label="Motion" wide value={!code ? '' : saved ? `w:${saved.id}` : example ? `e:${example.id}` : 'own'} onChange={(v) => {
      if (v === 'new') { applyCode({ name: 'My motion', unit: 'char', source: NEW_CODE }); openTab('code') } else if (v !== 'own') applyCode(v ? codes.find((c) => `w:${c.id}` === v) ?? EXAMPLES.find((e) => `e:${e.id}` === v) ?? null : null)
    }} options={<>
      <option value="">None</option>
      {code && !saved && !example && <option value="own">{code.name} (changed)</option>}
      <option value="new">New code</option>
      {codes.length > 0 && <optgroup label="Workspace">{codes.map((c) => <option key={c.id} value={`w:${c.id}`}>{c.name}</option>)}</optgroup>}
      <optgroup label="Examples">{EXAMPLES.map((e) => <option key={e.id} value={`e:${e.id}`}>{e.name}</option>)}</optgroup>
    </>} />
  )
}

/** One slider for each "param" line of the code. */
export function CodeParams({ code }: { code: CodeSpec }) {
  const s = compile(code.source)
  if (s instanceof ScriptError) return <p className="note wide bad">Line {s.line}: {s.message}</p>
  return s.params.map((q) => {
    const v = valueOf(q, code.values), step = q.max - q.min > 50 ? 1 : 0.01, set = (n: number) => put({ values: { ...code.values, [q.name]: n } }, q.name)
    return (
      <div className="wide slide" key={q.name}>
        <Num label={q.name} value={v} step={step} min={q.min} max={q.max} onChange={set} />
        <input type="range" aria-label={`${q.name} slider`} min={q.min} max={q.max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} onPointerUp={endGesture} />
      </div>
    )
  })
}

const PARTS = /((?:#|\/\/)[^\n]*|"[^"\n]*"?|'[^'\n]*'?|\b\d+\.?\d*\b|\b[A-Za-z_]\w*\b)/g
const INS = new Set(INPUTS.map(([k]) => k)), OUTS = new Set(OUTPUTS.map(([k]) => k))
const kindOf = (w: string, after: string) => (/^(#|\/\/)/.test(w) ? 'c' : /^["']/.test(w) ? 's' : /^\d/.test(w) ? 'n' : /^(param|if|else|and|or|not)$/.test(w) ? 'k' : OUTS.has(w) ? 'o' : INS.has(w) ? 'i' : /^\s*\(/.test(after) ? 'f' : '')
/** The text area lies on top of a colored copy of its text. Both grow with the content, so they never scroll apart. */
function Editor({ value, bad, onChange, onBlur }: { value: string; bad: number; onChange: (v: string) => void; onBlur: () => void }) {
  const parts = value.split(PARTS)
  return (
    <div className="editor">
      <div className="lines" aria-hidden="true">{value.split('\n').map((_, i) => <i key={i} className={i + 1 === bad ? 'bad' : ''}>{i + 1}</i>)}</div>
      <div className="sheet">
        <pre aria-hidden="true">{parts.map((w, i) => (i % 2 ? <span key={i} className={kindOf(w, parts[i + 1])}>{w}</span> : w))}{'\n'}</pre>
        <textarea aria-label="Code" spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
      </div>
    </div>
  )
}

const Words = ({ title, rows, onPick }: { title: string; rows: (readonly [string, string, ...unknown[]])[]; onPick: (w: string) => void }) => (
  <Section title={title} open={false}>
    <dl className="wide words">{rows.map(([k, note]) => <div key={k}><dt><button type="button" title="Put it at the end of the code" onClick={() => onPick(k)}>{k}</button></dt><dd>{note}</dd></div>)}</dl>
  </Section>
)

export function CodePane({ layer: l }: { layer: Layer | undefined }) {
  const code = l?.code ?? null, [draft, setDraft] = useState(code?.source ?? ''), host = useRef<HTMLDivElement>(null)
  useEffect(() => setDraft(code?.source ?? ''), [code?.source])
  if (!l) return <div className="props"><p className="note pad">Select a layer, then write how its letters move, or start from an example under Presets &gt; Code.</p></div>
  const s = compile(draft), bad = s instanceof ScriptError ? s : null
  const write = (source: string) => { setDraft(source); if (!(compile(source) instanceof ScriptError)) put({ source }, 'src') }
  return (
    <div className="props" ref={host}>
      <fieldset disabled={l.locked}>
        <div className="who">{code ? <input type="text" aria-label="Name of the code" className="pname" value={code.name} onChange={(e) => put({ name: e.target.value }, 'name')} /> : <b>Code</b>}<span>{l.name}{l.locked ? ' · locked' : ''}</span></div>
        <div className="grid"><CodePick code={code} />{code && l.type === 'text' && <div className="wide"><Seg<Unit> label="Runs for each" value={code.unit} options={UNITS} onChange={(unit) => put({ unit })} /></div>}</div>
        {code ? <>
          <Editor value={draft} bad={bad?.line ?? 0} onChange={write} onBlur={() => { if (draft !== code.source) put({ source: draft }, 'src'); endGesture() }} />
          <p className={`note pad${bad ? ' bad' : ''}`} role="status">{bad ? `Line ${bad.line}: ${bad.message}` : 'Works. Changes show at once.'}</p>
          <div className="row pad"><button type="button" className="go" disabled={!!bad} title="Keep this code for every project" onClick={() => void keepCode()}>Add to workspace</button><button type="button" onClick={() => applyCode(null)}>Remove</button></div>
          {!bad && s instanceof ScriptError === false && s.params.length > 0 && <Section title="Settings"><CodeParams code={code} /></Section>}
          <Words title="What you can set" rows={OUTPUTS} onPick={(w) => write(`${draft.trimEnd()}\n${w} = `)} />
          <Words title="What you can read" rows={INPUTS} onPick={(w) => write(`${draft.trimEnd()} ${w}`)} />
          <Words title="Functions" rows={FUNC_HELP} onPick={(w) => write(`${draft.trimEnd()} ${w}`)} />
          <p className="note pad"><a href="./guide.html#code" target="_blank" rel="noopener">How to write code</a></p>
        </> : <p className="note pad">Code decides for every moment where each letter is, how far it is squashed or stretched, and how it turns. It adds to the In, Loop and Out motions.</p>}
      </fieldset>
    </div>
  )
}

/** Short form for the Properties tab. */
export const CodeSection = ({ layer: l }: { layer: Layer }) => (
  <Section title="Code" open={!!l.code}>
    <CodePick code={l.code} />
    {l.code && <><CodeParams code={l.code} /><div className="row wide"><button type="button" onClick={() => openTab('code')}><Icon name="code" />Edit code</button></div></>}
  </Section>
)
