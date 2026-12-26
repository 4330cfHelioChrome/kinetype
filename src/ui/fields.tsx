import { createContext, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { fromHex, toHex } from '../engine/paths'
import { endGesture, project } from '../store'
import { Icon, type IconName } from './icons'

export function Section({ title, extra, open = true, children }: { title: string; extra?: ReactNode; open?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(open)
  // A section unfolds when its content appears, for example after a click on a preset.
  useEffect(() => { if (open) setOn(true) }, [open])
  return (
    <section className="sec">
      <h3><button type="button" aria-expanded={on} onClick={() => setOn(!on)}><i>{on ? '▾' : '▸'}</i>{title}</button>{extra}</h3>
      {on && <div className="grid">{children}</div>}
    </section>
  )
}

/** Keyframes for the fields of a panel. A field with a path `k` gets a ◆ and shows its value at the playhead. */
export interface Keying {
  value: (path: string) => number
  /** Whether the path has keyframes, and one at the playhead. */
  state: (path: string) => { on: boolean; here: boolean }
  set: (path: string, v: number) => void
  toggle: (path: string) => void
  menu: (e: MouseEvent, path: string, label: string) => void
}
export const KeyContext = createContext<Keying | null>(null)
export const Diamond = ({ on, here, label, onClick }: { on: boolean; here: boolean; label: string; onClick: () => void }) => (
  <button type="button" className={`kf${on ? ' on' : ''}${here ? ' here' : ''}`} title={here ? 'Remove this keyframe' : 'Add a keyframe at the playhead'} aria-label={`Keyframe for ${label}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.preventDefault(); onClick() }}>◆</button>
)

const show = (v: number, step: number) => String(Number(v.toFixed(step < 0.1 ? 3 : step < 1 ? 2 : 1)))

/** Number field. Dragging the label left or right changes the value; Shift is faster, Alt is finer. */
export function Num({ label, value, onChange, step = 1, min = -Infinity, max = Infinity, extra, onMenu, k }: {
  k?: string;  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; extra?: ReactNode; onMenu?: (e: MouseEvent) => void
}) {
  const [text, setText] = useState<string | null>(null), keying = useContext(KeyContext)
  if (k && keying) {
    const s = keying.state(k)
    extra = <>{extra}<Diamond {...s} label={label} onClick={() => keying.toggle(k)} /></>
    onMenu = (e) => keying.menu(e, k, label)
    if (s.on) { value = keying.value(k); onChange = (v) => keying.set(k, v) }
  }
  const drag = useRef<{ x: number; v: number } | null>(null)
  const put = (v: number) => { if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Number(v.toFixed(4))))) }
  const speed = (e: { shiftKey: boolean; altKey: boolean }) => step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)
  const commit = () => { if (text !== null && text.trim()) put(Number(text.replace(',', '.'))); setText(null) }
  return (
    <div className="fld">
      <span className="scrub" title="Drag to change" onContextMenu={onMenu}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, v: value } }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; d.v += (e.clientX - d.x) * speed(e) * 0.5; d.x = e.clientX; put(d.v) }}
        onPointerUp={() => { drag.current = null; endGesture() }}>{label}{extra}</span>
      <input type="text" inputMode="decimal" aria-label={label} value={text ?? show(value, step)}
        onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commit(); e.currentTarget.blur() }
          if (e.key === 'Escape') { setText(null); e.currentTarget.blur() }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); put(value + (e.key === 'ArrowUp' ? 1 : -1) * speed(e)) }
        }} />
    </div>
  )
}

/** Every color the project uses, so a palette stays consistent. */
function palette(): string[] {
  const p = project(), seen = new Set<string>()
  const add = (c: string | null | undefined) => { if (c && /^#[0-9a-f]{6}$/i.test(c)) seen.add(c.toLowerCase()) }
  if (p.background.type !== 'transparent') add(p.background.color)
  if (p.background.type === 'gradient') add(p.background.color2)
  add(p.background.pattern?.color)
  for (const l of p.layers) {
    if (l.type !== 'image') { add(l.fill?.color); add(l.fill?.color2); l.fill?.mid?.forEach((s) => add(s.color)); if (l.strokeWidth > 0) add(l.stroke) }
    if (l.type === 'text') { add(l.accent); add(l.mark?.color); Object.values(l.bits).forEach((b) => add(b.color)) }
    add(l.depth?.color); add(l.copies?.color)
    if (l.tracks.mix || l.props.mix) add(l.tint)
    if (l.loop?.preset === 'karaoke') add(l.loop.color)
  }
  return [...seen].slice(0, 14)
}

export function Color({ label, value, onChange, k }: { label: string; value: string; onChange: (v: string) => void; k?: string }) {
  const keying = useContext(KeyContext), s = k && keying ? keying.state(k) : null
  if (s?.on) { value = toHex(keying!.value(k!)); onChange = (c) => keying!.set(k!, fromHex(c)) }
  const [text, setText] = useState(value), [open, setOpen] = useState(false)
  useEffect(() => setText(value), [value])
  // The row closes a little later: if it closed on the press of a click, what lies below would move away from under the pointer.
  const closing = useRef(0)
  useEffect(() => () => clearTimeout(closing.current), [])
  return (
    <div className="fld" onFocus={(e) => { if (e.target.closest('.color')) { clearTimeout(closing.current); setOpen(true) } }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) closing.current = window.setTimeout(() => setOpen(false), 300) }}><span onContextMenu={s ? (e) => keying!.menu(e, k!, label) : undefined}>{label}{s && <Diamond {...s} label={label} onClick={() => keying!.toggle(k!)} />}</span>
      <div className="color">
        <input type="color" aria-label={`${label}, color picker`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} />
        <input type="text" aria-label={label} value={text} spellCheck={false} onChange={(e) => { setText(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase()) }} onBlur={() => setText(value)} />
      </div>
      {open && <div className="swatches">{palette().map((c) => <button type="button" key={c} title={`${c}, used in this project`} aria-label={`Use ${c}`} style={{ background: c }} onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(c)} />)}</div>}
    </div>
  )
}

export function Pick({ label, value, onChange, options, wide }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] | ReactNode; wide?: boolean }) {
  return (
    <label className={`fld${wide ? ' wide' : ''}`}><span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Array.isArray(options) && Array.isArray(options[0]) ? (options as [string, string][]).map(([v, n]) => <option key={v} value={v}>{n}</option>) : (options as ReactNode)}
      </select>
    </label>
  )
}

export const Check = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) => (
  <label className="fld chk"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
)

export function Seg<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string, IconName?][] }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, n, icon]) => <button type="button" key={v} aria-pressed={v === value} aria-label={n} title={icon && n} onClick={() => onChange(v)}>{icon ? <Icon name={icon} /> : n}</button>)}
    </div>
  )
}

export function Dialog({ title, onClose, children, busy, className }: { className?: string; title: string; onClose: () => void; children: ReactNode; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }}>
      <div className="dhead"><h2>{title}</h2><button type="button" className="x" aria-label="Close" disabled={busy} onClick={onClose}>✕</button></div>
      {children}
    </dialog>
  )
}
