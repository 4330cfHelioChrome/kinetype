const { app, ipcMain, shell } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const videos = require('./videos.cjs')
const { serve } = require('./mcp/server.cjs')
const { bundle, PARTS } = require('./mcp/bundle.cjs')
const { freePath } = require('./folder.cjs')
const { safeName } = require('./ffmpeg.cjs')

// The connection for AI programs. Off until the user switches it on. The tools run in the page; here are the server, its settings and files.
const PORT = 47325
const FILE = () => path.join(app.getPath('userData'), 'mcp.json'), COPY = () => path.join(app.getPath('userData'), 'mcp')
const newKey = () => crypto.randomBytes(24).toString('hex')
let settings = null, server = null, error = null, used = null, window = () => null, ready = false
function load() {
  if (settings) return settings
  let v = {}
  try { v = JSON.parse(fs.readFileSync(FILE(), 'utf8')) ?? {} } catch { /* first use */ }
  return settings = { on: v.on === true, port: Number.isInteger(v.port) && v.port > 1023 && v.port < 65536 ? v.port : PORT, key: typeof v.key === 'string' && v.key.length >= 32 ? v.key : newKey() }
}
function keep(o) {
  settings = { ...load(), ...o }
  fs.mkdirSync(path.dirname(FILE()), { recursive: true })
  fs.writeFileSync(FILE(), JSON.stringify(settings), { mode: 0o600 })
}

// Tools that wait for the page.
const waiting = new Map()
let next = 1
const drop = (why) => { for (const w of waiting.values()) w.no(new Error(why)); waiting.clear() }
exports.lost = () => { ready = false; drop('The window of Kinetype was closed or reloaded.') }
function call(name, args) {
  const win = window()
  if (!win || !ready) throw new Error('The window of Kinetype is not open. Ask the user to open it.')
  used = { name, time: Date.now() }
  return new Promise((ok, no) => {
    const id = next++, timer = setTimeout(() => { waiting.delete(id); no(new Error('Kinetype did not answer in time. A question may be open in its window.')) }, 240000)
    waiting.set(id, { ok: (v) => { clearTimeout(timer); ok(v) }, no: (e) => { clearTimeout(timer); no(e) } })
    win.webContents.send('ai', { id, name, args })
  })
}

/** Programs such as Claude Desktop start the bridge. It runs from a copy, because the place of the program changes with an AppImage. The extension for Claude Desktop uses this copy too, so it is always as new as the program. */
function putBridge() {
  fs.mkdirSync(COPY(), { recursive: true })
  // Written in one go and only when it is new: a bridge that is running watches these files. The list of the tools comes last.
  for (const f of PARTS) {
    const to = path.join(COPY(), f), data = fs.readFileSync(path.join(__dirname, 'mcp', f))
    try { if (fs.readFileSync(to).equals(data)) continue } catch { /* first time */ }
    fs.writeFileSync(`${to}.new`, data)
    fs.renameSync(`${to}.new`, to)
  }
}
async function start() {
  error = null
  const o = { key: () => load().key, call }
  try {
    putBridge()
    try { server = await serve({ ...o, port: load().port }) } catch (e) {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e
      server = await serve({ ...o, port: 0 })
    }
    keep({ on: true, port: server.port })
  } catch (e) { error = e.message }
}
async function stop() { const s = server; server = null; drop('The AI connection was switched off.'); await s?.close() }
const state = () => {
  const { port, key } = load()
  return { on: !!server, error, used, url: `http://127.0.0.1:${port}/mcp`, key, command: process.env.APPIMAGE || process.execPath,
    // An AppImage puts --no-sandbox in front on some systems, which Node.js refuses. It does not when the word is already there.
    args: [path.join(COPY(), 'bridge.cjs'), ...(process.env.APPIMAGE ? ['--no-sandbox'] : [])] }
}
let busy = Promise.resolve()
const inTurn = (fn) => { const r = busy.then(fn); busy = r.catch(() => {}); return r }

const KINDS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg', ogv: 'video/ogg', '3gp': 'video/3gpp', ts: 'video/mp2t', mts: 'video/mp2t', flv: 'video/x-flv' }

/** `allow(file, folder)` lets the export write there. */
exports.init = (handle, win, allow) => {
  window = win
  ipcMain.on('aiReady', (e) => { if (e.sender === win()?.webContents) ready = true })
  ipcMain.on('aiDone', (e, id, result, bad) => {
    if (e.sender !== win()?.webContents) return
    const w = waiting.get(id)
    waiting.delete(id)
    if (bad) w?.no(new Error(String(bad)))
    else w?.ok(result)
  })
  handle('aiState', state)
  handle('aiSwitch', (on) => inTurn(async () => { if (on && !server) await start(); else if (!on) { await stop(); keep({ on: false }) } return state() }))
  handle('aiNewKey', () => { keep({ key: newKey() }); return state() })
  /** Saves the file for Claude Desktop and shows it. A file of another version stays and gets a neighbour. */
  handle('aiBundle', async () => {
    const data = bundle(app.getVersion()), dir = app.getPath('downloads')
    await fs.promises.mkdir(dir, { recursive: true })
    let to = null
    for (const n of await fs.promises.readdir(dir)) if (/^kinetype( \d+)?\.mcpb$/.test(n) && (await fs.promises.readFile(path.join(dir, n)).catch(() => null))?.equals(data)) to = path.join(dir, n)
    if (!to) { to = freePath(dir, 'kinetype', '.mcpb'); await fs.promises.writeFile(to, data) }
    shell.showItemInFolder(to)
    return to
  })
  /** Only for a tool that is running, and only pictures, sounds and fonts. */
  handle('aiFile', async (file, clips) => {
    if (!waiting.size) throw new Error('Not allowed.')
    const type = KINDS[path.extname(String(file)).slice(1).toLowerCase()]
    if (!path.isAbsolute(String(file))) throw new Error(`${file}: give the full path.`)
    if (!type) throw new Error(`${path.basename(file)}: only images, videos, music and fonts can be added.`)
    let s
    try { s = await fs.promises.stat(file) } catch { throw new Error(`${file} is not there.`) }
    if ((type.startsWith('video/') || (clips === true && type.startsWith('audio/'))) && s.isFile()) return { name: path.basename(file), type, video: await videos.add(file) }
    if (!s.isFile() || s.size > 200e6) throw new Error(`${path.basename(file)} is not a file, or larger than 200 MB.`)
    return { name: path.basename(file), type, data: await fs.promises.readFile(file) }
  })
  handle('aiTarget', async (name, ext) => {
    if (!waiting.size) throw new Error('Not allowed.')
    const dir = path.join(app.getPath('videos'), 'Kinetype')
    await fs.promises.mkdir(dir, { recursive: true })
    // A sequence gets a folder of its own.
    const to = freePath(dir, safeName(name), ext ? `.${String(ext).replace(/[^a-z0-9]/g, '')}` : '')
    allow(ext ? to : null, ext ? null : dir)
    return { file: ext ? to : null, folder: ext ? null : dir, name: path.basename(to) }
  })
  if (load().on) void inTurn(start)
}
