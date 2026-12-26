import { useEffect, useRef, useState } from 'react'

/** Shows the title of what is under the mouse as a tip, sooner and easier to read than the one of the browser. */
export function Tips() {
  const [tip, setTip] = useState<{ text: string; key: string; r: DOMRect; up: boolean } | null>(null), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let el: Element | null = null, text = '', timer = 0, gone = 0
    const hide = () => {
      clearTimeout(timer)
      // The title goes back unless the program has set a new one meanwhile.
      if (el) { if (!el.hasAttribute('title')) el.setAttribute('title', text); el = null }
      setTip((t) => { if (t) gone = performance.now(); return null })
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return
      const to = (e.target as Element).closest?.('[title]') ?? null, inside = el?.contains(e.target as Node)
      if (inside && (!to || !el!.contains(to) || to === el)) return
      if (!to && !el) return
      hide()
      if (!to || !to.getAttribute('title')) return
      el = to
      text = to.getAttribute('title')!
      to.removeAttribute('title')
      const m = /^(.*?) \(((?:Ctrl|Shift|Alt)\+[^)]+|[A-Z?]|Del)\)$/s.exec(text)
      timer = window.setTimeout(() => { if (el?.isConnected) setTip({ text: m ? m[1] : text, key: m ? m[2] : '', r: el.getBoundingClientRect(), up: !!el.closest('.fld') }) }, performance.now() - gone < 300 ? 60 : 450)
    }
    const out = (e: PointerEvent) => { if (!e.relatedTarget) hide() }
    const list = [['pointerover', over], ['pointerout', out], ['pointerdown', hide], ['keydown', hide], ['wheel', hide]] as [string, (e: Event) => void][]
    for (const [n, f] of list) addEventListener(n, f, { capture: true, passive: true })
    return () => { hide(); for (const [n, f] of list) removeEventListener(n, f, true) }
  }, [])
  useEffect(() => {
    const b = box.current
    if (!tip || !b) return
    // As a popover it also lies above open windows.
    b.showPopover?.()
    const { width: w, height: h } = b.getBoundingClientRect(), y = tip.r.bottom + 6
    b.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, tip.r.left + Math.min(tip.r.width, 260) / 2 - w / 2))}px`
    // Above a field, so that its input stays free.
    const above = tip.r.top - h - 6
    b.style.top = `${(tip.up && above > 6) || y + h > innerHeight - 6 ? Math.max(6, above) : y}px`
  }, [tip])
  return tip && <div ref={box} className="tip" popover="manual" aria-hidden="true" key={tip.text + tip.r.x + tip.r.y}>{tip.text}{tip.key && <kbd>{tip.key}</kbd>}</div>
}
