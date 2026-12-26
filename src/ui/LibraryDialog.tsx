import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent } from 'react'
import { exportProjects } from '../actions'
import { desktop, type Entry, type FolderLook, type Listing, type Moved } from '../desktop'
import { currentFolder, follow, libraryPicture, openFromLibrary, replaceProject, saveHere, setFolder, useFile } from '../files'
import { emptyProject } from '../engine/project'
import { decodeImage, readDataUrl } from '../media'
import { openMenu, type Entries } from './ContextMenu'
import { Dialog } from './fields'
import { Icon, isIcon, type IconName } from './icons'

const api = desktop!
const LOOK_ICONS: IconName[] = ['folder', 'text', 'music', 'lyrics', 'camera', 'star', 'heart', 'bubble', 'image', 'shape', 'beat', 'code'], COLORS = ['#e8eaee', '#e8432e', '#f08a3c', '#e3c34a', '#7ab84c', '#7ab8a3', '#4fb3d9', '#5b7cfa', '#a06bf0', '#e86aa6']
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
const DRAG = 'application/x-kinetype'
const when = (t: number) => new Date(t).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
type Ask = { kind: 'new' } | { kind: 'rename' | 'move' | 'trash' | 'look'; entry: Entry } | { kind: 'look'; entry: null }

/** Reads the picture only when the card comes into view. */
function Picture({ entry }: { entry: Entry }) {
  const ref = useRef<HTMLSpanElement>(null), [src, setSrc] = useState<string | null>(null), [none, setNone] = useState(false)
  useEffect(() => {
    let here = true
    const eye = new IntersectionObserver((l) => {
      if (!l.some((e) => e.isIntersecting)) return
      eye.disconnect()
      void libraryPicture(entry.rel, entry.size ?? 0, () => here).then((d) => { if (here) { setSrc(d); setNone(!d) } })
    }, { rootMargin: '120px' })
    eye.observe(ref.current!)
    return () => { here = false; eye.disconnect() }
  }, [entry.rel, entry.time, entry.size])
  return <span className="pic" ref={ref}>{src ? <img src={src} alt="" draggable={false} /> : none && <Icon name="text" />}</span>
}
function FolderIcon({ look, base }: { look?: FolderLook; base: FolderLook }) {
  const icon = look?.icon ?? base.icon
  return <span className="pic dir" style={{ '--c': look?.color ?? base.color ?? 'var(--dim)' } as CSSProperties}>{look?.picture ? <img src={look.picture} alt="" draggable={false} /> : <Icon name={icon && isIcon(icon) ? icon : 'folder'} />}</span>
}

/** One line under the toolbar that asks for a name, a place or a yes. */
function Line({ label, start, options, button, onDone, onClose }: { label: string; start?: string; options?: [string, string][]; button: string; onDone: (v: string) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState(start ?? options?.[0]?.[0] ?? ''), [bad, setBad] = useState(''), first = useRef<HTMLElement | null>(null)
  useEffect(() => { first.current?.focus(); if (first.current instanceof HTMLInputElement) first.current.select() }, [])
  const keep = (el: HTMLElement | null) => { first.current ??= el }
  return (
    <form className="libask" onSubmit={(e) => { e.preventDefault(); onDone(v).then(onClose, (x) => setBad(x.message)) }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <label><span>{label}</span>
        {options ? <select ref={keep} value={v} onChange={(e) => setV(e.target.value)}>{options.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          : start !== undefined && <input type="text" ref={keep} value={v} maxLength={80} onChange={(e) => { setV(e.target.value); setBad('') }} />}</label>
      <button type="submit" className="dbtn" ref={keep}>{button}</button><button type="button" className="dbtn ghost" onClick={onClose}>Cancel</button>
      {bad && <p className="note bad" role="alert">{bad}</p>}
    </form>
  )
}

function LookForm({ entry, base, onDone, onClose }: { entry: Entry | null; base: FolderLook; onDone: () => void; onClose: () => void }) {
  const [look, setLook] = useState<FolderLook>(entry ? entry.look ?? {} : base), [bad, setBad] = useState(''), file = useRef<HTMLInputElement>(null)
  const put = (o: FolderLook, picture?: string | null) => {
    const next = { ...look, ...o, ...(picture !== undefined && { picture: picture ?? undefined }) }
    setLook(next)
    api.libraryLook(entry?.rel ?? '', { color: next.color, icon: next.icon }, picture).then(onDone, (e) => setBad(e.message))
  }
  async function upload(f: File) {
    try {
      const img = await decodeImage(await readDataUrl(f)), c = document.createElement('canvas'), n = Math.min(img.naturalWidth, img.naturalHeight)
      c.width = c.height = 128
      c.getContext('2d')!.drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 128, 128)
      put({}, c.toDataURL('image/png'))
    } catch (e) { setBad((e as Error).message) }
  }
  return (
    <div className="libask look">
      <b>{entry ? `Look of ${entry.name}` : 'Look of folders without their own'}</b>
      <div className="looks" role="group" aria-label="Color">{COLORS.map((c) => <button type="button" key={c} aria-label={c} aria-pressed={look.color === c} style={{ background: c }} onClick={() => put({ color: c })} />)}<input type="color" aria-label="Other color" value={look.color ?? '#8a919d'} onChange={(e) => put({ color: e.target.value })} /></div>
      <div className="looks" role="group" aria-label="Icon">{LOOK_ICONS.map((i) => <button type="button" key={i} aria-label={i} title={i} aria-pressed={!look.picture && (look.icon ?? 'folder') === i} onClick={() => put({ icon: i }, look.picture ? null : undefined)}><Icon name={i} /></button>)}</div>
      <div className="libbtns">
        {entry && <button type="button" className="dbtn ghost" onClick={() => file.current!.click()}>Own picture</button>}
        <button type="button" className="dbtn ghost" onClick={() => put({ color: undefined, icon: undefined }, entry ? null : undefined)}>Reset</button><button type="button" className="dbtn" onClick={onClose}>Done</button>
        <input type="file" ref={file} accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} />
      </div>
      {bad && <p className="note bad" role="alert">{bad}</p>}
    </div>
  )
}

/** The projects on this computer: a folder with folders in it. Desktop edition only. */
export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Listing | null>(null), [text, setText] = useState(''), [found, setFound] = useState<Entry[] | null>(null)
  const [sort, setSort] = useState(() => localStorage.getItem('kinetype.sort') ?? 'date'), [ask, setAsk] = useState<Ask | null>(null), [bad, setBad] = useState(''), [over, setOver] = useState<string | null>(null), [dirs, setDirs] = useState<string[]>([])
  const open = useFile(), turn = useRef(0), query = text.trim()
  const trouble = (e: unknown) => setBad(e instanceof Error ? e.message : String(e))
  const load = useCallback(async (rel = currentFolder()) => {
    const my = ++turn.current
    try {
      const d = await api.library(rel)
      if (my !== turn.current) return
      if (!d.missing) setFolder(d.rel)
      setData(d)
      if (query) { const r = await api.librarySearch(d.rel, query); if (my === turn.current) setFound(r) } else setFound(null)
    } catch (e) { trouble(e) }
  }, [query])
  useEffect(() => { const t = setTimeout(() => void load(), query ? 180 : 0); return () => clearTimeout(t) }, [load])
  // Files can change outside of the program.
  useEffect(() => { const f = () => void load(); addEventListener('focus', f); return () => removeEventListener('focus', f) }, [load])
  const go = (rel: string) => { setAsk(null); setBad(''); setFolder(rel); if (text) setText(''); else void load(rel) }
  const act = async (job: Promise<Moved | string | void>) => { const r = await job; if (r && typeof r === 'object' && data) follow(r, data.path); setBad(''); await load() }
  const run = (job: Promise<unknown>) => { setBad(''); job.then(() => load(), trouble) }
  const start = (a: Ask) => { setBad(''); if (a.kind === 'move') void api.libraryFolders().then((d) => { setDirs(d); setAsk(a) }, trouble); else setAsk(a) }
  const openEntry = (e: Entry) => { if (e.folder) go(e.rel); else { setBad(''); openFromLibrary(e.rel).then((ok) => { if (ok) onClose() }, trouble) } }
  async function exportAll(rel: string, name: string) {
    const list = await api.libraryProjects(rel)
    if (!list.length) throw new Error('There are no projects in this folder.')
    exportProjects({ name, from: rel, projects: list })
  }

  const shown = useMemo(() => [...(found ?? data?.entries ?? [])].sort((a, b) => Number(b.folder) - Number(a.folder) || (sort === 'name' || a.folder ? order(a.name, b.name) : b.time - a.time)), [data, found, sort])
  const menu = (ev: MouseEvent, e: Entry) => openMenu(ev, e.name, [
    { name: 'Open', run: () => openEntry(e) },
    e.folder ? { name: 'Export all', run: () => void exportAll(e.rel, e.name).catch(trouble) } : { name: 'Export', run: () => exportProjects({ name: e.name, from: e.in, projects: [e.rel] }) }, '',
    { name: 'Rename', run: () => start({ kind: 'rename', entry: e }) }, !e.folder && { name: 'Make a copy', run: () => run(api.libraryCopy(e.rel)) }, { name: 'Move to', run: () => start({ kind: 'move', entry: e }) }, e.folder && { name: 'Icon and color', run: () => start({ kind: 'look', entry: e }) }, '',
    { name: 'Show in the file manager', run: () => void api.libraryReveal(e.rel).catch(trouble) }, { name: 'Delete', run: () => start({ kind: 'trash', entry: e }) },
  ])
  const more = (): Entries => [
    { name: 'Export all of this folder', run: () => void exportAll(data!.rel, data!.rel.split('/').at(-1) || data!.name).catch(trouble) }, { name: 'Look of folders', run: () => start({ kind: 'look', entry: null }) }, { name: 'Show in the file manager', run: () => void api.libraryReveal(data!.rel).catch(trouble) }, '',
    { name: 'Change the library folder', run: () => void api.libraryChoose().then((ok) => { if (ok) go('') }, trouble) },
  ]
  /** A place that takes what is dropped on it. */
  const drop = (rel: string) => ({
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(rel) } }, onDragLeave: () => setOver(null),
    onDrop: (e: DragEvent) => { const from = e.dataTransfer.getData(DRAG); setOver(null); if (!from) return; e.preventDefault(); e.stopPropagation(); if (from !== rel) act(api.libraryMove(from, rel)).catch(trouble) },
  })
  const path = data ? data.rel.split('/').filter(Boolean) : []
  return (
    <Dialog title="Library" className="lib" onClose={onClose}>
      <div className="libbar">
        <nav className="crumbs" aria-label="Folder">{[data?.name ?? 'Library', ...path].map((n, i) => { const rel = path.slice(0, i).join('/'); return <span key={i}>{i > 0 && <i>/</i>}<button type="button" className={over === rel && i < path.length ? 'over' : ''} aria-current={i === path.length ? 'page' : undefined} title={i ? undefined : data?.path} onClick={() => go(rel)} {...(i < path.length ? drop(rel) : {})}>{n}</button></span> })}</nav>
        <input type="text" className="find" placeholder="Search" aria-label="Search projects" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value); localStorage.setItem('kinetype.sort', e.target.value) }}><option value="date">Newest first</option><option value="name">Name A to Z</option></select>
      </div>
      {!data?.missing && <div className="libbtns top">
        <button type="button" className="dbtn" onClick={() => void saveHere(data?.rel ?? '').then((ok) => { if (ok) void load(); else setBad('The project could not be saved here.') })}>Save project here</button><button type="button" className="dbtn ghost" onClick={() => void replaceProject(() => emptyProject(), 0, 'New project. Save puts it into the library.').then(onClose)}>New project</button>
        <button type="button" className="dbtn ghost" onClick={() => start({ kind: 'new' })}>New folder</button><button type="button" className="dbtn ghost" aria-haspopup="menu" disabled={!data} onClick={(e) => openMenu(e, 'Library', more())}>More</button>
      </div>}
      {ask?.kind === 'new' && <Line key="new" label="Name of the folder" start="" button="Make folder" onDone={(v) => act(api.libraryMkdir(data!.rel, v))} onClose={() => setAsk(null)} />}
      {ask?.kind === 'rename' && <Line key={ask.entry.rel} label="New name" start={ask.entry.name} button="Rename" onDone={(v) => act(api.libraryRename(ask.entry.rel, v))} onClose={() => setAsk(null)} />}
      {ask?.kind === 'move' && <Line key={ask.entry.rel} label={`Move ${ask.entry.name} to`} options={[['', data!.name] as [string, string], ...dirs.map((d): [string, string] => [d, d])].filter(([d]) => d !== ask.entry.in && d !== ask.entry.rel && !d.startsWith(`${ask.entry.rel}/`))} button="Move" onDone={(v) => act(api.libraryMove(ask.entry.rel, v))} onClose={() => setAsk(null)} />}
      {ask?.kind === 'trash' && <Line key={ask.entry.rel} label={`Move ${ask.entry.name}${ask.entry.folder ? ' and everything in it' : ''} to the recycle bin?`} button="Delete" onDone={() => act(api.libraryTrash(ask.entry.rel))} onClose={() => setAsk(null)} />}
      {ask?.kind === 'look' && <LookForm key={ask.entry?.rel ?? ''} entry={ask.entry} base={data?.look ?? {}} onDone={() => void load()} onClose={() => setAsk(null)} />}
      {bad && <p className="note bad libbad" role="alert">{bad}</p>}
      <div className="libcards">
        {shown.map((e) => {
          const on = !e.folder && !!data && open?.file.replaceAll('\\', '/') === `${data.path.replaceAll('\\', '/')}/${e.rel}`
          return (
            <div key={e.rel} className={`pcard${on ? ' on' : ''}${over === e.rel ? ' over' : ''}`} onContextMenu={(ev) => menu(ev, e)} {...(e.folder ? drop(e.rel) : {})}>
              <button type="button" className="open" draggable onDragStart={(ev) => { ev.dataTransfer.setData(DRAG, e.rel); ev.dataTransfer.effectAllowed = 'move' }} onClick={() => openEntry(e)}>
                {e.folder ? <FolderIcon look={e.look} base={data?.look ?? {}} /> : <Picture entry={e} />}
                <b title={e.name}>{e.name}</b><span>{found && e.in ? `${e.in} · ` : ''}{e.folder ? [count(e.projects ?? 0, 'project'), e.folders ? count(e.folders, 'folder') : ''].filter(Boolean).join(', ') : on ? 'Open now' : when(e.time)}</span>
              </button>
              <button type="button" className="dots" aria-label={`Menu of ${e.name}`} aria-haspopup="menu" onClick={(ev) => menu(ev, e)}>⋯</button>
            </div>
          )
        })}
        {data && !shown.length && <p className="note empty">{data.missing ?? (query ? 'Nothing has this name.' : 'This folder has no projects yet. Save the open project here, or make a folder.')}{data.missing && <button type="button" className="dbtn" onClick={() => void api.libraryChoose().then((ok) => { if (ok) go('') }, trouble)}>Choose a folder</button>}</p>}
      </div>
    </Dialog>
  )
}
