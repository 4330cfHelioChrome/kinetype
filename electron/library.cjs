const { app, dialog, shell } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const F = require('./folder.cjs')
const P = require('./pack.cjs')
const videos = require('./videos.cjs')
const { safeName } = require('./ffmpeg.cjs')

// Where the library is, which files outside of it the page may write, and the pictures of the projects.
const SETTINGS = () => path.join(app.getPath('userData'), 'library.json'), PICTURES = () => path.join(app.getPath('userData'), 'pictures')
const FILTER = [{ name: 'Kinetype project', extensions: ['kinetype'] }]
let settings = null
function load() {
  if (settings) return settings
  let v = {}
  try { v = JSON.parse(fs.readFileSync(SETTINGS(), 'utf8')) ?? {} } catch { /* first start */ }
  return settings = { dir: typeof v.dir === 'string' ? v.dir : null, look: F.cleanLook(v.look), files: Array.isArray(v.files) ? v.files.filter((f) => typeof f === 'string') : [] }
}
const keep = (o) => { settings = { ...load(), ...o }; fs.mkdirSync(path.dirname(SETTINGS()), { recursive: true }); fs.writeFileSync(SETTINGS(), JSON.stringify(settings)) }

/** Made in the Documents folder at the first use. A chosen folder that is missing, such as one on a drive that is not plugged in, is never replaced. */
function root() {
  const { dir } = load()
  if (!dir) {
    const made = path.join(app.getPath('documents'), 'Kinetype')
    fs.mkdirSync(made, { recursive: true })
    keep({ dir: made })
    return made
  }
  if (!fs.existsSync(dir)) throw new Error(`The library folder is not there: ${dir}`)
  return dir
}
const inLibrary = (file) => { try { F.inside(root(), path.relative(root(), file)); return true } catch { return false } }
/** The page may write to projects in the library and to those that the user opened or saved with a system dialog. */
const allowed = (file) => typeof file === 'string' && path.isAbsolute(file) && file.toLowerCase().endsWith(F.EXT) && (load().files.includes(file) || inLibrary(file))
exports.trust = (file) => { if (!inLibrary(file)) keep({ files: [file, ...load().files.filter((f) => f !== file)].slice(0, 30) }) }

// A picture has the time of its project. When the times differ, the project has changed and the picture is drawn again.
const pictureOf = (file) => path.join(PICTURES(), `${crypto.createHash('sha1').update(file).digest('hex')}.png`)
async function putPicture(file, data) {
  if (typeof data !== 'string' || data.length > 3000000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data)) return
  try {
    const { mtime } = await fs.promises.stat(file), to = pictureOf(file)
    await fs.promises.mkdir(PICTURES(), { recursive: true })
    await fs.promises.writeFile(to, Buffer.from(data.split(',')[1], 'base64'))
    await fs.promises.utimes(to, mtime, mtime)
  } catch { /* only a picture */ }
}
async function getPicture(file) {
  try {
    const from = pictureOf(file), [a, b] = await Promise.all([fs.promises.stat(file), fs.promises.stat(from)])
    return Math.abs(a.mtimeMs - b.mtimeMs) < 1000 ? `data:image/png;base64,${(await fs.promises.readFile(from)).toString('base64')}` : null
  } catch { return null }
}
const told = (file) => ({ file, name: F.stem(path.basename(file)), rel: inLibrary(file) ? F.relOf(root(), file) : null })
const opened = async (file) => { const text = await P.read(file, videos.pathOf); exports.trust(file); return { ...told(file), text } }
exports.opened = opened

/** Registers what the page can ask for. */
exports.init = (handle, window) => {
  handle('library', (rel) => {
    const { dir, look } = load()
    let r
    try { r = root() } catch (e) { return { path: dir, name: path.basename(dir), rel: '', look, entries: [], missing: e.message } }
    let at = String(rel ?? '')
    try { if (!fs.statSync(F.inside(r, at)).isDirectory()) at = '' } catch { at = '' }
    return { path: r, name: path.basename(r), rel: at, look, entries: F.list(r, at), missing: null }
  })
  handle('librarySearch', (rel, text) => F.search(root(), rel, text))
  handle('libraryFolders', () => F.folders(root()))
  handle('libraryProjects', (rel) => F.projects(root(), rel))
  handle('libraryChoose', async () => {
    const r = await dialog.showOpenDialog(window(), { title: 'Choose the library folder', defaultPath: load().dir ?? app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return false
    keep({ dir: r.filePaths[0] })
    return true
  })
  handle('libraryMkdir', (rel, name) => F.mkdir(root(), rel, name))
  handle('libraryRename', (rel, name) => F.rename(root(), rel, name))
  handle('libraryCopy', (rel) => F.copy(root(), rel))
  handle('libraryMove', (rel, into) => F.move(root(), rel, into))
  handle('libraryTrash', async (rel) => { const from = F.item(root(), rel); await shell.trashItem(from); return { from, to: null } })
  handle('libraryReveal', async (rel) => { if (rel) shell.showItemInFolder(F.item(root(), rel)); else await shell.openPath(root()) })
  handle('libraryLook', (rel, look, picture) => { if (rel) F.setLook(root(), rel, look, picture); else keep({ look: F.cleanLook(look) }) })
  handle('libraryRead', (rel) => opened(F.item(root(), rel)))
  handle('libraryPicture', (rel) => getPicture(F.item(root(), rel)))
  handle('libraryKeepPicture', (rel, data) => putPicture(F.item(root(), rel), data))

  handle('openProject', async () => {
    const r = await dialog.showOpenDialog(window(), { defaultPath: load().dir ?? undefined, filters: FILTER, properties: ['openFile'] })
    return r.canceled || !r.filePaths[0] ? null : opened(r.filePaths[0])
  })
  /** For a file that was dropped on the window. The preload script takes the path from the file itself, not from the page. */
  handle('openDropped', (file) => { if (!path.isAbsolute(String(file)) || !file.toLowerCase().endsWith(F.EXT)) throw new Error('This file is not a Kinetype project.'); return opened(file) })
  handle('fileExists', (file) => allowed(file) && fs.existsSync(file))
  const store = async (file, text, picture, keys) => { await P.write(file, text, (keys ?? []).map(videos.pathOf)); exports.trust(file); await putPicture(file, picture); return told(file) }
  handle('saveProject', (file, text, picture, keys) => { if (!allowed(file)) throw new Error('Not allowed.'); return store(file, text, picture, keys) })
  handle('saveNew', (rel, name, text, picture, keys) => {
    const r = root()
    let dir = F.inside(r, rel)
    if (!fs.existsSync(dir)) dir = r
    return store(F.freePath(dir, safeName(name)), text, picture, keys)
  })
  handle('saveProjectAs', async (rel, name, text, picture, keys) => {
    let dir = app.getPath('documents')
    try { dir = F.inside(root(), rel) } catch { /* the library is missing */ }
    const r = await dialog.showSaveDialog(window(), { defaultPath: path.join(dir, safeName(name) + F.EXT), filters: FILTER })
    if (r.canceled || !r.filePath) return null
    return store(r.filePath.toLowerCase().endsWith(F.EXT) ? r.filePath : r.filePath + F.EXT, text, picture, keys)
  })
  handle('askSave', async (name) => {
    const r = await dialog.showMessageBox(window(), { type: 'question', title: 'Kinetype', buttons: ['Save', 'Do not save', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true, message: `Save the changes to "${String(name).slice(0, 80)}"?`, detail: 'Without saving, they are lost when another project opens.' })
    return ['save', 'drop', 'cancel'][r.response]
  })
}
