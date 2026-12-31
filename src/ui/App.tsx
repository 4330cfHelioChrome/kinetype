import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { editParts, getTool, setTool, addCounter, addMarker, beatFromMusic, changeBeatHere, openBeat, seekBeat, snapToBeat, addShape, keepCode, openTab, pickWorkspace, saveStyle, saveWorkspace, setLeft, setPanel, startLibrary, seekKey, sequenceSelected, setScene, addText, beats, cutToMarkers, fail, importFiles, openDialog, pickAudio, pickFont, pickImage, pickProject, say, useUi } from '../actions'
import { COVERS } from '../engine/scenes'
import { closeGaps, coverHere, detachSound, editClips, endWithLast, fitClips, freezeHere, joinNext, pickSound, pickVideo, removeClosing, splitHere, trimHere, turnClips } from '../clips'
import { TRANSITIONS } from '../engine/clip'
import { desktop } from '../desktop'
import { emptyProject, TEMPLATES } from '../engine/project'
import type { ShapeKind } from '../engine/types'
import { propAt, withProp } from '../engine/keyframes'
import { isPlaying, now, pause, seek, setRange, step, subscribe as onPlayer, toggle } from '../player'
import { CAMERA, copy, copyStyle, duplicate, get, PROJECT, paste, pasteKey, pasteStyle, project, redo, removeSelected, reorder, select, splitSelected, subscribe, undo, update, updateLayers, useStore } from '../store'
import { frameSelection, keyAll } from './CameraPane'
import { ExportDialog } from './ExportDialog'
import { FindDialog, type Hit } from './FindDialog'
import { Tips } from './Tips'
import { WORDS } from '../find'
import { didStep, showSteps } from '../steps'
import { HelpDialog } from './HelpDialog'
import { autosave, openGiven, replaceProject, restore, save, saveAs, startWith, useDirty } from '../files'
import { LibraryDialog } from './LibraryDialog'
import { AiDialog } from './AiDialog'
import { startAi, useAi } from '../ai'
import { GitHubMark, Icon, type IconName } from './icons'
import { Inspector } from './Inspector'
import { ContextMenu, openMenu } from './ContextMenu'
import { appMenu, SHAPES } from './menus'
import { LyricsDialog } from './LyricsDialog'
import { PresetsPane, TemplatesPane, WorkspacePane } from './Presets'
import { Stage } from './Stage'
import { Timeline } from './Timeline'

const REPO = 'https://github.com/4330cfHelioChrome/kinetype'
const guide = () => void open(new URL('guide.html', location.href).href, '_blank', 'noopener')
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** Name, command, shortcut, icon. */
type Item = [string, () => void, string?, IconName?] | null

const newProject = () => void replaceProject(() => emptyProject(), 0, desktop ? 'New project. Save puts it into the library.' : 'New project. Undo brings the old one back.').catch(fail)
const pasteAny = () => { if (!pasteKey(now())) paste() }
const takeStyle = () => say(copyStyle() ? 'Style copied. Select other layers and paste it.' : 'Select a layer first.')
const giveStyle = () => { if (!pasteStyle()) say('Copy a style first.', true) }
const split = (unit: 'char' | 'word' | 'line') => { const n = splitSelected(unit); say(n ? `Split into ${n} layers. Move them, or let the camera fly through them.` : 'Select a text layer first.', !n) }
const camera = () => select([CAMERA])
const MENUS: [string, Item[]][] = [
  ['File', [['New', newProject], ['Open', () => void pickProject(), 'Ctrl+O'], ['Save', () => void save(), 'Ctrl+S'], ...(desktop ? [['Save as', () => void saveAs(), 'Ctrl+Shift+S'], ['Library', () => openDialog('library'), 'Ctrl+L'], ['Connect an AI', () => openDialog('ai')]] satisfies Item[] : []), null, ['Save workspace', saveWorkspace], ['Open workspace', () => void pickWorkspace()], null, ['Export', () => openDialog('export'), 'Ctrl+E']]],
  ['Edit', [['Undo', undo, 'Ctrl+Z'], ['Redo', redo, 'Ctrl+Shift+Z'], null, ['Copy', copy, 'Ctrl+C'], ['Paste', pasteAny, 'Ctrl+V'], ['Duplicate', duplicate, 'Ctrl+D'], ['Split at playhead', splitHere, 'S'], null, ['Copy style', takeStyle, 'Ctrl+Alt+C'], ['Paste style', giveStyle, 'Ctrl+Alt+V'], ['Save style', saveStyle], null, ['Edit letters or points', editParts, 'E'], ['Edit code', () => openTab('code')], ['Add code to workspace', () => void keepCode()], null, ['Split into words', () => split('word')], ['Split into lines', () => split('line')], ['Split into letters', () => split('char')], ['Play one after another', () => sequenceSelected(null)], ['Start 0.1 s apart', () => sequenceSelected(0.1)], null, ['Move up', () => reorder(1), 'Ctrl+]'], ['Move down', () => reorder(-1), 'Ctrl+['], ['Delete', removeSelected, 'Del'], null, ['Select all', () => select(project().layers.map((l) => l.id)), 'Ctrl+A']]],
  ['Add', [['Text', () => addText(), 'T', 'text'], ['Counting number', () => addCounter(), '', 'number'], ...SHAPES.map(([k, n]): Item => [n, () => addShape(k), '', k]), ['Pen', () => setTool('pen'), 'P', 'pen'], ['Freehand', () => setTool('draw'), 'D', 'draw'], ['Image', () => void pickImage(), '', 'image'], ['Video', () => void pickVideo(), '', 'video'], ['Sound clip', () => void pickSound(), '', 'sound'], ['Font files', () => void pickFont(), '', 'font'], null, ...COVERS.map(([k, n]): Item => [`${n} transition`, () => coverHere(k), '', 'cover'])]],
  ['Video', [['Add video', () => void pickVideo()], ['Add sound', () => void pickSound()], null, ['Split at the playhead', splitHere, 'S'], ['Cut off the start', () => trimHere('start'), '['], ['Cut off the end', () => trimHere('end'), ']'], ['Delete and close the gap', removeClosing, 'Shift+Del'], ['Close all gaps', closeGaps], ['End the project with the last layer', endWithLast], null,
    ['Freeze the picture', () => freezeHere()], ['Play backwards', turnClips], ...TRANSITIONS.slice(0, 1).map(([id, n]): Item => [`${n} into the next clip`, () => joinNext(id)]), null, ['Fill the canvas', () => fitClips('fill')], ['Fit into the canvas', () => fitClips('fit')], null, ['Mute', () => editClips((l) => ({ ...l, muted: !l.muted }))], ['Detach the sound', detachSound]]],
  ['Camera', [['Select the camera', camera, 'C'], ['Show the selection here', frameSelection, 'F'], ['Keyframe the position', keyAll, 'K'], null, ['Camera view', () => setScene(false)], ['Whole scene', () => setScene(true)]]],
  ['Audio', [['Add music', () => void pickAudio()], ['Lyrics', () => openDialog('lyrics')], null, ['Set the beat', () => openBeat(), 'B'], ['Change the beat here', changeBeatHere, 'Shift+B'], ['Beat from the music', beatFromMusic], ['Move selection to the beat', snapToBeat, 'Q'], ['Place selection on beats', cutToMarkers], null, ['Detect beats', beats], ['Set marker', addMarker, 'M'], ['Clear markers', () => update((p) => ({ ...p, markers: [] }))]]],
  ['Help', [['Find', () => openDialog('find'), 'Ctrl+F'], ['First steps', () => { showSteps(); setLeft('presets') }], ['Quick help', () => openDialog('help'), '?'], ['Guide ↗', guide], desktop ? ['Check for updates', () => void desktop!.update()] : ['Install the program ↗', () => void open('./download.html', '_blank', 'noopener')], ['GitHub repository ↗', () => void open(REPO, '_blank', 'noopener')]]],
]

/** The menus as entries of the search. */
const COMMANDS: Hit[] = MENUS.flatMap(([menu, items]) => items.flatMap((it) => (it && it[0] !== 'Find' ? { name: it[0], where: menu, key: it[2], run: it[1], words: `${WORDS[it[0]] ?? ''} ${menu === 'Add' ? 'add new insert' : ''}` } : [])))

function Tool({ icon, label, title, onClick, disabled, pressed }: { icon: IconName; label?: string; title: string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return <button type="button" title={title} aria-label={title.replace(/ \(.*/, '')} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Icon name={icon} />{label && <span className="lbl">{label}</span>}</button>
}

function Menu({ label, title, items, className = 'mbar', openOn, setOpen }: { label: ReactNode; title?: string; items: Item[]; className?: string; openOn: boolean; setOpen: (v: boolean, hover?: boolean) => void }) {
  return (
    <span className="menuwrap">
      <button type="button" className={className} title={title} aria-label={title} aria-haspopup="menu" aria-expanded={openOn} onClick={() => setOpen(!openOn)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(true, true) }}>{label}</button>
      {openOn && <div className="menu" role="menu">{items.map((it, i) => (it ? <button type="button" role="menuitem" key={i} onClick={() => { setOpen(false); it[1]() }}>{it[3] ? <span className="mico"><Icon name={it[3]} />{it[0]}</span> : it[0]}{it[2] && <kbd>{it[2]}</kbd>}</button> : <hr key={i} />))}</div>}
    </span>
  )
}

/** Moves the selected layers by whole pixels, on the keyframe under the playhead if they are animated. */
const nudge = (dx: number, dy: number) => updateLayers(get().selected, (l) => {
  const t = Math.min(l.end, Math.max(l.start, now())) - l.start, by = (o: typeof l, p: 'x' | 'y', d: number) => (d ? withProp(o, p, t, propAt(o, p, t) + d) : o)
  return by(by(l, 'x', dx), 'y', dy)
}, 'nudge')

function useShortcuts() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], .ctx')) return
      const el = e.target as HTMLElement, typing = el.matches('input:not([type=checkbox]):not([type=range]), textarea, select')
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      const hit = (fn: () => void) => { e.preventDefault(); fn() }
      if (mod && k === 's') return hit(() => void (desktop && e.shiftKey ? saveAs() : save()))
      if (mod && k === 'l' && desktop) return hit(() => openDialog('library'))
      if (mod && e.code === 'KeyF') return hit(() => openDialog('find'))
      if (mod && k === 'o') return hit(() => void pickProject())
      if (mod && k === 'e') return hit(() => openDialog('export'))
      if (typing) return
      if (mod && e.altKey) {
        if (e.code === 'KeyC') return hit(takeStyle)
        if (e.code === 'KeyV') return hit(giveStyle)
        return
      }
      if (mod) {
        if (k === 'z') return hit(e.shiftKey ? redo : undo)
        if (k === 'y') return hit(redo)
        if (k === 'c' && !getSelection()?.toString()) return hit(copy)
        if (k === 'v') return hit(pasteAny)
        if (k === 'd') return hit(duplicate)
        if (k === 'a') return hit(() => select(project().layers.map((l) => l.id)))
        if (e.code === 'BracketRight') return hit(() => reorder(1))
        if (e.code === 'BracketLeft') return hit(() => reorder(-1))
        return
      }
      if (e.altKey) {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]
        if (d) hit(() => nudge(d[0] * (e.shiftKey ? 10 : 1), d[1] * (e.shiftKey ? 10 : 1)))
        return
      }
      // Physical keys, so the shortcuts also work with a Korean input method.
      if (e.code === 'Space') return hit(() => { (document.activeElement as HTMLElement | null)?.blur(); if (!e.repeat) toggle() })
      if (e.code === 'ArrowLeft') return hit(() => step(e.shiftKey ? -10 : -1))
      if (e.code === 'ArrowRight') return hit(() => step(e.shiftKey ? 10 : 1))
      if (e.code === 'Home') return hit(() => seek(0))
      if (e.code === 'End') return hit(() => seek(project().duration))
      if (e.code === 'Delete' && e.shiftKey) return hit(removeClosing)
      if (e.code === 'BracketLeft') return hit(() => trimHere('start'))
      if (e.code === 'BracketRight') return hit(() => trimHere('end'))
      if (e.code === 'Delete' || e.code === 'Backspace') return hit(removeSelected)
      if (e.code === 'KeyT') return hit(() => addText())
      if (e.code === 'KeyP') return hit(() => setTool('pen'))
      if (e.code === 'KeyD') return hit(() => setTool('draw'))
      if (e.code === 'KeyE') return hit(editParts)
      if (e.code === 'KeyS') return hit(splitHere)
      if (e.code === 'KeyC') return hit(camera)
      if (e.code === 'KeyF') return hit(frameSelection)
      if (e.code === 'KeyK') return hit(keyAll)
      if (e.code === 'KeyI') return hit(() => setRange('a'))
      if (e.code === 'KeyO') return hit(() => setRange('b'))
      if (e.code === 'KeyJ') return hit(() => seekKey(-1))
      if (e.code === 'KeyL') return hit(() => seekKey(1))
      if (e.code === 'KeyM') return hit(addMarker)
      if (e.key === '?') return hit(() => openDialog('help'))
      if (e.code === 'KeyB') return hit(e.shiftKey ? changeBeatHere : () => openBeat())
      if (e.code === 'KeyQ') return hit(snapToBeat)
      if (e.code === 'Comma') return hit(() => seekBeat(-1))
      if (e.code === 'Period') return hit(() => seekBeat(1))
      if (e.code === 'Escape') { if (getTool()) setTool(''); else select([]) }
    }
    addEventListener('keydown', down)
    return () => removeEventListener('keydown', down)
  }, [])
}

function useSession() {
  useEffect(() => onPlayer(() => { if (isPlaying()) didStep('watch') }), [])
  useEffect(() => {
    let timer = 0, warned = false, off = () => {}
    void startLibrary().catch(fail)
    void (async () => {
      const back = await restore()
      if (back) say('Your last project is back.')
      else { startWith(TEMPLATES[1].make()); seek(TEMPLATES[1].peek) }
      off = subscribe(() => {
        clearTimeout(timer)
        timer = window.setTimeout(() => autosave().catch(() => { if (!warned) { warned = true; say('This browser cannot keep the project. Save it as a file before you leave.', true) } }), 800)
      })
      desktop?.onOpenFile(openGiven)
      startAi()
    })().catch(fail)
    return () => { clearTimeout(timer); off() }
  }, [])
}

/** Drag bar between panes. */
function Splitter({ dir, onDrag }: { dir: 'x' | 'y'; onDrag: (d: number) => void }) {
  const last = useRef(0)
  return <div className={`split ${dir}`} role="separator" aria-orientation={dir === 'x' ? 'vertical' : 'horizontal'}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = dir === 'x' ? e.clientX : e.clientY }}
    onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const v = dir === 'x' ? e.clientX : e.clientY; onDrag(v - last.current); last.current = v }} />
}

export function App() {
  const ui = useUi(), ai = useAi()
  const [menu, setMenu] = useState<string | null>(null)
  const left = ui.left
  const [dim, setDim] = useState(() => ({ l: clamp(innerWidth * 0.18, 216, 300), r: clamp(innerWidth * 0.22, 256, 360), b: clamp(innerHeight * 0.28, 170, 340) }))
  const name = useStore((s) => s.project.name), n = useStore((s) => s.selected.filter((i) => i !== CAMERA && i !== PROJECT).length), camOn = useStore((s) => s.selected[0] === CAMERA), layers = useStore((s) => s.project.layers.length)
  const keyed = useStore((s) => !!s.key), canUndo = useStore((s) => s.past.length > 0), canRedo = useStore((s) => s.future.length > 0)
  useShortcuts()
  useSession()
  const dirty = useDirty()
  useEffect(() => { document.title = `${dirty ? '● ' : ''}${name} · Kinetype` }, [name, dirty])
  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.menuwrap')) setMenu(null) }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', close) }
  }, [menu])
  const opener = (id: string) => (v: boolean, hover?: boolean) => { if (hover) { if (menu && menu !== 'shape' && id !== 'shape') setMenu(id) } else setMenu(v ? id : null) }
  return (
    <div className="wrap" onContextMenu={(e) => { if (!(e.target as Element).closest('input:not([type=checkbox]):not([type=range]):not([type=color]), textarea, a, dialog')) openMenu(e, ...appMenu()) }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void importFiles([...e.dataTransfer.files]) }}>
      <header className="mast">
        <h1><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 6v20M25 6 9 16l16 10" fill="none" stroke="currentColor" strokeWidth="2.6" /><g fill="var(--bg)" stroke="currentColor" strokeWidth="1.6"><rect x="5" y="4" width="4" height="4" /><rect x="5" y="24" width="4" height="4" /><rect x="23" y="4" width="4" height="4" /><rect x="23" y="24" width="4" height="4" /></g></svg>Kinetype</h1>
        <nav className="menubar" aria-label="Menus">{MENUS.map(([label, items]) => <Menu key={label} label={label} items={items} openOn={menu === label} setOpen={opener(label)} />)}</nav>
        <button type="button" className="findbtn" title="Find a command, setting, preset or help (Ctrl+F)" aria-label="Find" onClick={() => openDialog('find')}><Icon name="search" /><span>Find anything</span><kbd>Ctrl+F</kbd></button>
        <button type="button" className="dbtn" onClick={() => openDialog('export')}>Export</button>
        <button type="button" className="dbtn" title={dirty ? 'There are changes that are not in the file yet (Ctrl+S)' : 'Ctrl+S'} onClick={() => void save()}>Save{dirty && <i className="unsaved" />}</button>
        {desktop && <button type="button" className="dbtn ghost" title="Your projects on this computer (Ctrl+L)" onClick={() => openDialog('library')}>Library</button>}
        {ai?.on && <button type="button" className="dbtn ghost" title="AI programs can work in this project. Click for the settings." onClick={() => openDialog('ai')}>AI<i className="aion" /></button>}
        <span className="grow" />
        {!desktop && <a className="installbtn" href="./download.html" target="_blank" rel="noopener" aria-label="Install the program" title="Get Kinetype as a program for Windows, macOS and Linux: 4K, ProRes, motion blur, your own fonts, library, AI connection"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10" /></svg><span>Install the program</span></a>}
      </header>
      <main className="studio" data-panel={ui.panel} style={{ '--l': `${dim.l}px`, '--r': `${dim.r}px`, '--b': `${dim.b}px` } as CSSProperties}>
        <section className="pane left" aria-label="Library">
          <div className="ptabs" role="tablist">
            <button type="button" role="tab" className="ptab" aria-selected={left === 'presets'} onClick={() => setLeft('presets')}>Presets</button>
            <button type="button" role="tab" className="ptab" aria-selected={left === 'workspace'} onClick={() => setLeft('workspace')}>Workspace</button>
            <button type="button" role="tab" className="ptab" aria-selected={left === 'templates'} onClick={() => setLeft('templates')}>Templates</button>
          </div>
          {left === 'presets' ? <PresetsPane /> : left === 'workspace' ? <WorkspacePane /> : <TemplatesPane />}
        </section>
        <Splitter dir="x" onDrag={(d) => setDim((v) => ({ ...v, l: clamp(v.l + d, 150, 520) }))} />
        <section className="pane centre" aria-label="Preview">
          <div className="ptabs"><span className="ptab on">Preview</span></div>
          <div className="tools">
            <Tool icon="text" label="Text" title="Add text (T)" onClick={() => addText()} />
            <Menu label={<><Icon name="shape" /><span className="lbl">Shape</span></>} title="Add a shape" className="" items={SHAPES.map(([k, s]): Item => [s, () => addShape(k), '', k])} openOn={menu === 'shape'} setOpen={opener('shape')} />
            <Tool icon="pen" title="Pen: click for corners, drag for curves (P)" pressed={ui.tool === 'pen'} onClick={() => setTool(ui.tool === 'pen' ? '' : 'pen')} />
            <Tool icon="draw" title="Freehand (D)" pressed={ui.tool === 'draw'} onClick={() => setTool(ui.tool === 'draw' ? '' : 'draw')} />
            <Tool icon="image" label="Image" title="Add an image" onClick={() => void pickImage()} />
            <Tool icon="video" label="Video" title="Add a video" onClick={() => void pickVideo()} />
            <Tool icon="music" label="Music" title="Add music" onClick={() => void pickAudio()} />
            <Tool icon="lyrics" label="Lyrics" title="Add timed lyrics" onClick={() => openDialog('lyrics')} />
            <Tool icon="camera" label="Camera" title="Camera (C)" pressed={camOn} onClick={() => select(camOn ? [] : [CAMERA])} />
            <span className="gap" />
            <Tool icon="undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo} />
            <Tool icon="redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo} />
            <Tool icon="copy" title="Duplicate (Ctrl+D)" disabled={!n} onClick={duplicate} />
            <Tool icon="split" title="Split at the playhead (S)" disabled={!layers} onClick={splitHere} />
            <Tool icon="trash" title="Delete (Del)" disabled={!n && !keyed} onClick={removeSelected} />
          </div>
          <Stage />
        </section>
        <Splitter dir="x" onDrag={(d) => setDim((v) => ({ ...v, r: clamp(v.r - d, 230, 560) }))} />
        <section className="pane right" aria-label="Properties">
          <Inspector />
        </section>
        <Splitter dir="y" onDrag={(d) => setDim((v) => ({ ...v, b: clamp(v.b - d, 110, 620) }))} />
        <Timeline />
        <nav className="panelbar" aria-label="Panels">
          {([['lib', 'library', 'Library'], ['props', 'sliders', 'Properties'], ['time', 'time', 'Timeline']] as const).map(([id, icon, name]) => <button type="button" key={id} aria-pressed={ui.panel === id} onClick={() => setPanel(id)}><Icon name={icon} />{name}</button>)}
        </nav>
      </main>
      <div className="status"><span className={ui.bad ? 'bad' : ''} role="status">{ui.status}</span><span>{n ? `${n} selected · ` : ''}{layers} layer{layers === 1 ? '' : 's'}</span></div>
      <footer><span>Made by <a href="https://github.com/4330cfHelioChrome" target="_blank" rel="noopener">4330cfHelioChrome</a>{!desktop && <> · <a href="./download.html" target="_blank" rel="noopener">Program for Windows, macOS and Linux</a></>}</span><a className="gh" href={REPO} target="_blank" rel="noopener" aria-label="GitHub repository" title="GitHub repository"><GitHubMark /></a></footer>
      <ContextMenu />
      <Tips />
      {ui.dialog === 'find' && <FindDialog commands={COMMANDS} onClose={() => openDialog(null)} />}
      {ui.dialog === 'library' && <LibraryDialog onClose={() => openDialog(null)} />}
      {ui.dialog === 'ai' && <AiDialog onClose={() => openDialog(null)} />}
      {ui.dialog === 'export' && <ExportDialog onClose={() => openDialog(null)} />}
      {ui.dialog === 'lyrics' && <LyricsDialog onClose={() => openDialog(null)} />}
      {ui.dialog === 'help' && <HelpDialog onClose={() => openDialog(null)} />}
    </div>
  )
}
