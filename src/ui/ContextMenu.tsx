import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './icons'

/** One entry: a command, a switch (`on` is set), or a group with more entries. False and null leave it out; a string is a dividing line with that name. */
export interface Entry { name: string; run?: () => void; key?: string; on?: boolean; off?: boolean; icon?: IconName; more?: Entries }
export type Entries = (Entry | string | null | false)[]

let open: { x: number; y: number; title: string; items: Entries; back: Element | null } | null = null
const subs = new Set<() => void>()
const show = (v: typeof open) => { open = v; subs.forEach((f) => f()) }
const closeMenu = () => { if (open) show(null) }

/** Opens the menu of the thing that was clicked with the right button. */
export function openMenu(e: SyntheticEvent, title: string, items: Entries) {
  e.preventDefault()
  e.stopPropagation()
  const { clientX, clientY } = e.nativeEvent as MouseEvent
  let x = clientX, y = clientY
  // The menu key of a keyboard has no position.
  if (!x && !y) { const r = (e.target as Element).getBoundingClientRect(); x = r.left + 8; y = r.bottom }
  show({ x, y, title, items, back: document.activeElement })
}

/** Drops empty groups and lines that divide nothing. */
function tidy(items: Entries): (Entry | string)[] {
  const list = items.filter((it): it is Entry | string => it !== null && it !== false && (typeof it === 'string' || !it.more || tidy(it.more).length > 0))
  return list.filter((it, i) => typeof it !== 'string' || (i < list.length - 1 && typeof list[i + 1] !== 'string' && (i > 0 || it !== '')))
}

function List({ items, x, y, title, flip, done }: { items: Entries; x: number; y: number; title?: string; flip?: number; done: () => void }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ x, y }), [sub, setSub] = useState<{ i: number; x: number; y: number; flip: number } | null>(null), timer = useRef(0)
  // The entry under the mouse. Only real movement counts: a menu may open right under a resting pointer.
  const over = useRef(-1)
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect(), left = x + r.width > innerWidth - 6 ? (flip ?? innerWidth - 6) - r.width : x
    setPos({ x: Math.max(6, Math.min(innerWidth - 6 - r.width, left)), y: Math.max(6, Math.min(y, innerHeight - 6 - r.height)) })
    // On a phone the group covers its parent, so nothing is focused that would open a keyboard.
    ref.current!.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [x, y, flip])
  useEffect(() => () => clearTimeout(timer.current), [])
  const group = (el: HTMLElement, i: number) => { const r = el.getBoundingClientRect(); setSub({ i, x: r.right - 2, y: r.top - 4, flip: r.left + 2 }) }
  const list = tidy(items), inner = sub && (list[sub.i] as Entry | undefined)?.more
  return <>
    <div className="ctx" role="menu" aria-label={title} ref={ref} onPointerLeave={() => { over.current = -1 }} style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        const all = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], at = all.indexOf(document.activeElement as HTMLElement)
        const go = (i: number) => all[(i + all.length) % all.length]?.focus()
        if (e.key === 'ArrowDown') go(at + 1)
        else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1)
        else if (e.key === 'Home') go(0)
        else if (e.key === 'End') go(-1)
        else if (e.key === 'ArrowRight' && all[at]?.getAttribute('aria-haspopup')) all[at].click()
        else if (e.key === 'ArrowLeft' && flip !== undefined) done()
        else if (e.key !== 'Escape' && e.key !== 'Tab') return
        else closeMenu()
        e.preventDefault()
        e.stopPropagation()
      }}>
      {title && <b className="ctxname">{title}</b>}
      {list.map((it, i) => (typeof it === 'string' ? <div className="ctxline" key={i}>{it}</div> : (
        <button type="button" key={i} role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.on} disabled={it.off} aria-haspopup={it.more ? 'menu' : undefined} aria-expanded={it.more ? sub?.i === i : undefined}
          onPointerMove={(e) => { if (e.pointerType !== 'mouse' || over.current === i || !(e.movementX || e.movementY)) return; over.current = i; clearTimeout(timer.current); const el = e.currentTarget; timer.current = window.setTimeout(() => (it.more ? group(el, i) : setSub(null)), 130) }}
          onClick={(e) => { if (it.more) { clearTimeout(timer.current); group(e.currentTarget, i); return } closeMenu(); it.run?.() }}>
          <i>{it.on ? '✓' : it.icon && <Icon name={it.icon} />}</i><span>{it.name}</span>{it.key && <kbd>{it.key}</kbd>}{it.more && <em>▸</em>}
        </button>
      )))}
    </div>
    {sub && inner && <List key={sub.i} items={inner} x={sub.x} y={sub.y} flip={sub.flip} done={() => { const i = sub.i; setSub(null); ref.current?.querySelectorAll<HTMLElement>(':scope > button, :scope > .ctxline, :scope > .ctxname')[i + (title ? 1 : 0)]?.focus() }} />}
  </>
}

/** Fingers have no right button: holding one still opens the same menu. */
function useLongPress() {
  useEffect(() => {
    let timer = 0, x = 0, y = 0, sent = -Infinity, held = false
    const stop = () => clearTimeout(timer)
    const down = (e: PointerEvent) => {
      stop()
      held = false
      const el = e.target as Element
      if (e.pointerType === 'mouse' || !e.isPrimary || el.closest('input, textarea, select, dialog, .ctx')) return
      x = e.clientX
      y = e.clientY
      timer = window.setTimeout(() => {
        sent = performance.now()
        held = true
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y }
        // Ends the drag that this touch may have begun.
        el.dispatchEvent(new PointerEvent('pointercancel', { ...init, pointerId: e.pointerId, pointerType: e.pointerType }))
        el.dispatchEvent(new MouseEvent('contextmenu', init))
      }, 500)
    }
    const move = (e: PointerEvent) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 8) stop() }
    // Android sends its own event for the same press, and a click when the finger is lifted.
    const native = (e: Event) => { stop(); if (e.isTrusted && performance.now() - sent < 1500) { e.preventDefault(); e.stopImmediatePropagation() } }
    const click = (e: Event) => { if (held && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation() } held = false }
    const up = () => { stop(); if (held) setTimeout(() => { held = false }, 80) }
    addEventListener('pointerdown', down, true)
    addEventListener('pointermove', move, true)
    addEventListener('pointerup', up, true)
    addEventListener('pointercancel', stop, true)
    addEventListener('contextmenu', native, true)
    addEventListener('click', click, true)
    return () => { stop(); removeEventListener('pointerdown', down, true); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', stop, true); removeEventListener('contextmenu', native, true); removeEventListener('click', click, true) }
  }, [])
}

export function ContextMenu() {
  const m = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => open)
  useLongPress()
  useEffect(() => {
    if (!m) return
    const out = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.ctx'))) closeMenu() }
    addEventListener('pointerdown', out, true)
    addEventListener('wheel', out, true)
    addEventListener('resize', closeMenu)
    addEventListener('blur', closeMenu)
    return () => {
      removeEventListener('pointerdown', out, true); removeEventListener('wheel', out, true); removeEventListener('resize', closeMenu); removeEventListener('blur', closeMenu)
      if (m.back instanceof HTMLElement && m.back.isConnected && (!document.activeElement || document.activeElement === document.body)) m.back.focus({ preventScroll: true })
    }
  }, [m])
  // An open dialog covers the rest of the page, so the menu has to be in it.
  return m && createPortal(<div onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}><List key={`${m.x},${m.y},${m.title}`} items={m.items} x={m.x} y={m.y} title={m.title} done={closeMenu} /></div>, document.querySelector('dialog[open]') ?? document.body)
}
