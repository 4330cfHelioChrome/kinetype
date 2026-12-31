const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { startEncoder, safeName, removeQuietly } = require('./ffmpeg.cjs')
const { checkUpdates } = require('./updates.cjs')
const { inside } = require('./folder.cjs')
const library = require('./library.cjs')
const ai = require('./mcp.cjs')
const videos = require('./videos.cjs')
const listen = require('./listen.cjs')

const DIST = path.join(__dirname, '..', 'dist')
const ORIGIN = 'app://kinetype'
let win = null

// A real origin (unlike file://) gives the page storage, video encoding and local fonts.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

if (!app.requestSingleInstanceLock()) app.quit()

const projectIn = (argv) => argv.slice(1).find((a) => a.toLowerCase().endsWith('.kinetype') && fs.existsSync(a))
let toOpen = projectIn(process.argv)
function sendFile() {
  if (!win || !toOpen) return
  const f = toOpen
  toOpen = null
  library.opened(path.resolve(f)).then((file) => win?.webContents.send('openFile', file), (e) => dialog.showErrorBox('Kinetype', e.message))
}
app.on('open-file', (e, f) => { e.preventDefault(); toOpen = f; if (ready) sendFile() })
app.on('second-instance', (_e, argv) => {
  toOpen = projectIn(argv)
  if (win) { if (win.isMinimized()) win.restore(); win.focus() }
  sendFile()
})
let ready = false
ipcMain.on('ready', () => { ready = true; sendFile() })

// The page may only write where the user pointed a system dialog.
const files = new Set(), folders = new Set(), written = new Set()
const jobs = new Map()
let nextJob = 1

const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN + '/')) return { error: 'Not allowed.' }
  try { return { value: await fn(...args) } } catch (err) { return { error: err.message } }
})

library.init(handle, () => win)
videos.init(handle)
listen.init(handle, () => win)
ai.init(handle, () => win, (file, folder) => { if (file) files.add(file); if (folder) folders.add(folder) })

handle('pickFile', async (name, ext) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), `${safeName(name)}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })
  if (r.canceled || !r.filePath) return null
  files.add(r.filePath)
  return r.filePath
})
handle('pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled) return null
  folders.add(r.filePaths[0])
  return r.filePaths[0]
})
handle('start', async (o) => {
  const whole = [o.width, o.height].every((v) => Number.isInteger(v) && v > 0 && v <= 8192) && o.fps > 0 && o.fps <= 240
  if (!whole) throw new Error('Unsupported size or frame rate.')
  let out
  if (o.file) {
    if (!files.has(o.file)) throw new Error('Not allowed.')
    out = o.file
  } else {
    if (!folders.has(o.folder)) throw new Error('Not allowed.')
    const name = safeName(o.name), into = inside(o.folder, o.sub ?? '')
    await fs.promises.mkdir(into, { recursive: true })
    if (o.format === 'png') {
      const dir = path.join(into, name)
      await fs.promises.mkdir(dir, { recursive: true })
      out = path.join(dir, 'frame_%05d.png')
    } else out = path.join(into, `${name}.${{ mp4: 'mp4', prores: 'mov', webm: 'webm' }[o.format]}`)
  }
  let wav = null
  if (o.wav) {
    wav = path.join(os.tmpdir(), `kinetype-${process.pid}-${nextJob}.wav`)
    await fs.promises.writeFile(wav, Buffer.from(o.wav))
  }
  const id = nextJob++
  // A "%" in the path would be read as a frame number pattern, so it is doubled for sequences.
  const target = o.format === 'png' ? path.join(path.dirname(out).replaceAll('%', '%%'), path.basename(out)) : out
  jobs.set(id, { enc: startEncoder(o, wav, target), wav, out, sequence: o.format === 'png' })
  return id
})
const job = (id) => { const j = jobs.get(id); if (!j) throw new Error('This export has ended.'); return j }
handle('frame', (id, buf) => job(id).enc.frame(buf))
handle('finish', async (id) => {
  const j = job(id)
  await j.enc.finish()
  jobs.delete(id)
  if (j.wav) await removeQuietly(j.wav)
  const shown = j.sequence ? path.dirname(j.out) : j.out
  written.add(shown)
  return shown
})
handle('cancel', async (id) => {
  const j = jobs.get(id)
  if (!j) return
  jobs.delete(id)
  await j.enc.cancel()
  if (j.wav) await removeQuietly(j.wav)
  if (!j.sequence) await removeQuietly(j.out)
})
handle('reveal', (p) => { if (written.has(p) || folders.has(p)) shell.showItemInFolder(p) })

const exporting = () => jobs.size > 0
handle('update', () => checkUpdates(true, exporting))

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 900, minHeight: 600, backgroundColor: '#0f1114', autoHideMenuBar: true, title: 'Kinetype',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  })
  // The editor has its own menus; the system one would take over its shortcuts.
  if (process.platform !== 'darwin') win.removeMenu()
  // The guide, a page of the program itself, gets its own window. Every other link opens in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.split('#')[0] === ORIGIN + '/guide.html') return { action: 'allow', overrideBrowserWindowOptions: { width: 1060, height: 860, autoHideMenuBar: true, title: 'Kinetype guide', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } } }
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('did-create-window', (guide) => {
    if (process.platform !== 'darwin') guide.removeMenu()
    guide.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    guide.webContents.on('will-navigate', (e, url) => {
      if (url.startsWith(ORIGIN + '/guide.html')) return
      e.preventDefault()
      if (url.startsWith('https://')) shell.openExternal(url)
      else { guide.close(); win?.focus() }
    })
  })
  // Browsers bring this menu for text fields, Electron does not. Elsewhere the page shows its own and stops the event.
  win.webContents.on('context-menu', (_e, m) => {
    if (m.isEditable) Menu.buildFromTemplate([{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]).popup({ window: win })
  })
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) e.preventDefault() })
  win.webContents.on('will-prevent-unload', (e) => {
    const go = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1, message: 'An export is still running.', detail: 'Closing stops it.' })
    if (go === 0) e.preventDefault()
  })
  win.webContents.on('did-start-loading', () => ai.lost())
  win.on('closed', () => { win = null; ready = false; ai.lost(); for (const [id, j] of jobs) { jobs.delete(id); void j.enc.cancel() } })
  win.loadURL(ORIGIN + '/index.html')
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const at = decodeURIComponent(new URL(req.url).pathname)
    if (at.startsWith('/videos/')) return videos.serve(req, at.slice(8))
    const file = path.normalize(path.join(DIST, at))
    if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  const allowed = new Set(['local-fonts', 'fullscreen', 'clipboard-sanitized-write'])
  session.defaultSession.setPermissionRequestHandler((_w, p, done) => done(allowed.has(p)))
  session.defaultSession.setPermissionCheckHandler((_w, p) => allowed.has(p))
  createWindow()
  setTimeout(() => checkUpdates(false, exporting), 4000)
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
