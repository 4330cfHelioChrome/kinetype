import { useEffect, useRef, useState } from 'react'
import { pickFont } from '../actions'
import { desktop, systemFonts } from '../desktop'
import { KOREAN_FONTS, LATIN_FONTS } from '../fonts'
import { useLibrary } from '../library'
import { useStore } from '../store'
import { Icon } from './icons'

let systemList: string[] | null = null
const face = (f: string) => ({ fontFamily: `"${f.replace(/["\\]/g, '')}", "Noto Sans KR", sans-serif` })

/** Font list in which every name is written in its own font. */
export function FontPicker({ value, onChange }: { value: string; onChange: (font: string) => void }) {
  const [open, setOpen] = useState(false), [find, setFind] = useState(''), [system, setSystem] = useState(systemList ?? [])
  const assets = useStore((s) => s.project.assets), mine = useLibrary().fonts.map((f) => f.name)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!systemList) void systemFonts().then((f) => { if (f.length) systemList = f; setSystem(f) }) }, [])
  const own = Object.values(assets).filter((a) => a.kind === 'font' && !mine.includes(a.name)).map((a) => a.name)
  const groups: [string, string[]][] = [['Your fonts', mine], ['In this project', own], ['Latin', LATIN_FONTS], ['Korean', KOREAN_FONTS], ['Installed', system]]
  const known = groups.some(([, l]) => l.includes(value)), q = find.trim().toLowerCase()
  const shown = groups.map(([g, l]): [string, string[]] => [g, l.filter((f) => f.toLowerCase().includes(q))]).filter(([, l]) => l.length)
  const flat = shown.flatMap(([, l]) => l)
  useEffect(() => { if (open) box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [open, value])
  const move = (d: number) => { const i = flat.indexOf(value), f = flat[Math.min(flat.length - 1, Math.max(0, i < 0 ? 0 : i + d))]; if (f) onChange(f) }
  return (
    <div className="fld wide fontpick" data-f="Font" onKeyDown={(e) => {
      if (!open) return
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1) }
      else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); if (q && flat[0] && !flat.includes(value)) onChange(flat[0]); setOpen(false) }
    }}>
      <span>Font</span>
      <button type="button" className="fontbtn" aria-label={`Font: ${value}`} aria-expanded={open} style={face(value)} onClick={() => { setFind(''); setOpen(!open) }}>{value}{!known && ' (missing)'}<i>▾</i></button>
      {open && (
        <div className="fontlist" ref={box}>
          <div className="fonthead">
            <input type="text" autoFocus={matchMedia('(pointer: fine)').matches} placeholder="Search" aria-label="Search fonts" value={find} onChange={(e) => setFind(e.target.value)} />
            <button type="button" title="Upload TTF, OTF, WOFF or WOFF2 files" onClick={() => void pickFont()}><Icon name="upload" />Upload</button>
          </div>
          <div role="listbox" aria-label="Fonts">
            {shown.map(([g, l]) => (
              <div role="group" aria-label={g} key={g}><b>{g}</b>
                {l.map((f) => <button type="button" role="option" key={f} aria-selected={f === value} style={face(f)} onClick={() => { onChange(f); setOpen(false) }}>{f}{g === 'Korean' && <em>가나다</em>}</button>)}
              </div>
            ))}
            {!flat.length && <p className="note pad">No font with this name.{desktop ? '' : ' Upload its file, or use the desktop program for installed fonts.'}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
