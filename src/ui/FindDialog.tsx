import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addMotion, addText, applyCode, applyEffect, applyPreset, fail, openTab, reveal, setLeft, setPresetTab } from '../actions'
import { EFFECTS } from '../engine/effects'
import { IN_OUT, LOOPS } from '../engine/presets'
import { TEMPLATES } from '../engine/project'
import { EXAMPLES, codeOf } from '../engine/script'
import { replaceProject } from '../files'
import { score, SETTINGS, TOPICS, WORDS } from '../find'
import { seek } from '../player'
import { project, select } from '../store'
import { Dialog } from './fields'

export interface Hit { name: string; /** Where it is found by hand. */ where: string; note?: string; words?: string; key?: string; run: () => void; also?: () => void; low?: boolean }
const KIND = { text: 'Text layer', shape: 'Shape', image: 'Image', video: 'Video', picture: 'Image and video', layer: 'Layer', project: 'Project', camera: 'Camera' }
const ORDER = ['Commands', 'Settings', 'Motions and effects', 'Layers', 'Templates', 'Guide']
/** What an empty search shows: the things people need first. */
const FIRST = ['Text', 'Export', 'Quick help', 'Add music', 'Counting number', 'Pen']

function index(commands: Hit[]): [string, Hit[]][] {
  const motion = (tab: 'in' | 'loop' | 'out', name: string, list: { id: string; name: string }[]) => list.map((m): Hit => ({ name: m.name, where: `Presets > ${name}`, words: WORDS[m.name], run: () => { setLeft('presets'); setPresetTab(tab); applyPreset(tab, m.id) }, also: () => addMotion(tab, m.id) }))
  return [
    ['Commands', commands],
    ['Settings', SETTINGS.map((s) => ({ name: s.label, where: `${KIND[s.owner]} > ${s.section}`, note: s.help, words: s.words, low: !!s.needs, run: () => reveal(s) }))],
    ['Motions and effects', [...motion('in', 'In', IN_OUT), ...motion('loop', 'Loop', LOOPS), ...motion('out', 'Out', IN_OUT).map((h) => ({ ...h, low: true })),
      ...EFFECTS.map((e): Hit => ({ name: e.name, where: 'Presets > Effects', note: e.note, words: WORDS[e.name], run: () => { setLeft('presets'); setPresetTab('fx'); applyEffect(e) } })),
      ...EXAMPLES.map((c): Hit => ({ name: c.name, where: 'Presets > Code', words: 'motion code', low: true, run: () => { setLeft('presets'); setPresetTab('code'); if (!project().layers.length) addText(); applyCode(codeOf(c)) } }))]],
    ['Layers', project().layers.map((l) => ({ name: l.type === 'text' ? l.text.replace(/\s+/g, ' ').slice(0, 60) || l.name : l.name, where: `Layer at ${l.start.toFixed(1)} s`, words: `${l.name} ${l.type}`, run: () => { select([l.id]); seek(Math.min(l.end - 0.02, l.start + Math.min(1.2, (l.end - l.start) / 2))); openTab('props') } }))],
    ['Templates', TEMPLATES.map((t) => ({ name: t.name, where: 'Templates', note: t.note, words: `template ${WORDS[t.name] ?? ''}`, run: () => void replaceProject(() => t.make(), t.peek, `${t.name} loaded. Press Space to play.`).catch(fail) }))],
    ['Guide', TOPICS.map(([id, name, words]) => ({ name, where: 'Guide ↗', words: `guide ${words}`, low: true, run: () => void open(new URL(`guide.html#${id}`, location.href).href, '_blank', 'noopener') }))],
  ]
}

/** Marks what was typed inside a name. */
function mark(name: string, q: string): ReactNode {
  const i = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1
  return i < 0 ? name : <>{name.slice(0, i)}<mark>{name.slice(i, i + q.length)}</mark>{name.slice(i + q.length)}</>
}

/** One search over commands, settings, presets, layers, templates and the guide. */
export function FindDialog({ onClose, commands }: { onClose: () => void; commands: Hit[] }) {
  const all = useMemo(() => index(commands), [commands]), [q, setQ] = useState(''), [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), query = q.trim()
  const groups = useMemo(() => {
    if (!query) return [['Often needed', FIRST.flatMap((n) => commands.find((c) => c.name === n) ?? [])]] as [string, Hit[]][]
    const found = all.map(([g, hits]) => {
      const list = hits.map((h) => ({ h, v: score(query, h.name, h.words, h.note) * (h.low ? 0.8 : 1) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
      return { g, top: list[0]?.v ?? 0, hits: list.slice(0, 8).map((x) => x.h) }
    }).filter((x) => x.hits.length)
    return found.sort((a, b) => b.top - a.top || ORDER.indexOf(a.g) - ORDER.indexOf(b.g)).map((x): [string, Hit[]] => [x.g, x.hits])
  }, [query, all, commands])
  const flat = groups.flatMap(([, h]) => h), cur = Math.min(at, flat.length - 1)
  useEffect(() => { box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [cur, query])
  // The window has to be gone before the command opens another one or moves the focus.
  const go = (h: Hit | undefined, on = false) => { if (!h) return; onClose(); setTimeout(() => (on && h.also && project().layers.length ? h.also() : h.run()), 30) }
  let i = -1
  return (
    <Dialog title="Find" className="find" onClose={onClose}>
      <input type="text" className="q" autoFocus role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={cur >= 0 ? `hit${cur}` : undefined} aria-label="What are you looking for?" placeholder="What do you want to do? For example: glow, curved, 4K, speed" spellCheck={false} value={q} onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (flat.length) setAt((cur + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length) }
          else if (e.key === 'Enter') { e.preventDefault(); go(flat[cur], e.shiftKey) }
        }} />
      <div className="hits" id="found" role="listbox" aria-label="Results" ref={box}>
        {groups.map(([g, hits]) => (
          <div key={g} role="group" aria-label={g}><h4>{g}</h4>
            {hits.map((h) => { const n = ++i; return (
              <button type="button" role="option" id={`hit${n}`} key={n} tabIndex={-1} aria-selected={n === cur} onPointerMove={() => { if (n !== cur) setAt(n) }} onClick={(e) => go(h, e.shiftKey)}>
                <b>{mark(h.name, query)}</b><span>{h.where}</span>{h.key && <kbd>{h.key}</kbd>}{h.note && <i>{h.note}</i>}
              </button>) })}
          </div>
        ))}
        {!flat.length && <p className="note">Nothing found for "{query}". Try another word, or look in the <a href="./guide.html" target="_blank" rel="noopener">guide</a>.</p>}
      </div>
      <p className="note keys"><kbd>↑</kbd> <kbd>↓</kbd> choose <kbd>Enter</kbd> go there <kbd>Esc</kbd> close</p>
    </Dialog>
  )
}
