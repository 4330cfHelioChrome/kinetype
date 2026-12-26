const fs = require('node:fs')
const path = require('node:path')

// The project library on disk: a folder of .kinetype files. Folders inside it are listed as folders. Every function takes the root
// of the library and paths relative to it, written with "/". Nothing here overwrites a file. No Electron, so it can be tested.
const EXT = '.kinetype', DEPTH = 8, MOST = 500
const LOOK = '.kinetype-folder.json', PICTURE = '.kinetype-folder.png'
const isProject = (n) => n.toLowerCase().endsWith(EXT)
const stem = (n) => (isProject(n) ? n.slice(0, -EXT.length) : n)
const order = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/** The full path of something in the library. Throws when it would lead out of it. */
function inside(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw new Error('Not allowed.')
  const full = path.resolve(root, rel || '.'), back = path.relative(root, full)
  if (back === '..' || back.startsWith('..' + path.sep) || path.isAbsolute(back)) throw new Error('Not allowed.')
  return full
}
const relOf = (root, full) => path.relative(root, full).split(path.sep).join('/')
/** Something in the library, but not the library itself. */
function item(root, rel) {
  const full = inside(root, rel)
  if (full === path.resolve(root)) throw new Error('Not allowed.')
  if (!fs.existsSync(full)) throw new Error('It is no longer there.')
  return full
}
/** A name that every system accepts. */
function plainName(name) {
  const n = String(name ?? '').trim()
  if (!n || n.length > 80 || /[<>:"/\\|?*\u0000-\u001f]/.test(n) || /^\.|\.$/.test(n) || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) throw new Error('Use a plain name, without / \\ : * ? " < > |')
  return n
}
/** The first free path: "name", "name 2", "name 3". */
function freePath(dir, name, ext = EXT) {
  let full = path.join(dir, name + ext)
  for (let i = 2; fs.existsSync(full); i++) full = path.join(dir, `${name} ${i}${ext}`)
  return full
}

/** Keeps what is usable of a folder look: a color and the name of an icon. */
function cleanLook(v) {
  const o = {}
  if (v && typeof v === 'object') {
    if (/^#[0-9a-f]{6}$/i.test(v.color)) o.color = v.color
    if (typeof v.icon === 'string' && /^[a-zA-Z]{1,20}$/.test(v.icon)) o.icon = v.icon
  }
  return o
}
/** The look is kept in the folder, so it stays with it when the folder is moved or shared. */
function readLook(dir) {
  let look = {}
  try { look = cleanLook(JSON.parse(fs.readFileSync(path.join(dir, LOOK), 'utf8'))) } catch { /* none */ }
  try { look.picture = `data:image/png;base64,${fs.readFileSync(path.join(dir, PICTURE)).toString('base64')}` } catch { /* none */ }
  return look
}
/** `picture`: PNG as a data URL, null to remove it, undefined to leave it. */
function setLook(root, rel, look, picture) {
  const dir = item(root, rel), clean = cleanLook(look)
  if (typeof picture === 'string') {
    if (picture.length > 800000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(picture)) throw new Error('This picture cannot be used.')
    fs.writeFileSync(path.join(dir, PICTURE), Buffer.from(picture.split(',')[1], 'base64'))
  } else if (picture === null) fs.rmSync(path.join(dir, PICTURE), { force: true })
  if (Object.keys(clean).length) fs.writeFileSync(path.join(dir, LOOK), JSON.stringify(clean))
  else fs.rmSync(path.join(dir, LOOK), { force: true })
}

const read = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')) } catch { return [] } }
function entry(root, dir, d) {
  const full = path.join(dir, d.name), base = { rel: relOf(root, full), in: relOf(root, dir) }
  try {
    if (d.isDirectory()) {
      const names = read(full)
      return { ...base, folder: true, name: d.name, time: fs.statSync(full).mtimeMs, projects: names.filter((x) => x.isFile() && isProject(x.name)).length, folders: names.filter((x) => x.isDirectory()).length, look: readLook(full) }
    }
    if (d.isFile() && isProject(d.name)) { const s = fs.statSync(full); return { ...base, folder: false, name: stem(d.name), time: s.mtimeMs, size: s.size } }
  } catch { /* gone in the meantime */ }
  return null
}
const list = (root, rel) => { const dir = inside(root, rel); return read(dir).map((d) => entry(root, dir, d)).filter(Boolean) }

/** Calls fn for everything below a folder. It ends when fn returns false. */
function walk(dir, fn, depth = 0) {
  for (const d of read(dir).sort((a, b) => order(a.name, b.name))) {
    if (fn(dir, d) === false) return false
    if (d.isDirectory() && depth < DEPTH && walk(path.join(dir, d.name), fn, depth + 1) === false) return false
  }
  return true
}
/** Everything below a folder whose name has all the words. */
function search(root, rel, text) {
  const words = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean), out = []
  if (words.length) walk(inside(root, rel), (dir, d) => {
    const name = stem(d.name).toLowerCase()
    if (words.every((w) => name.includes(w))) { const e = entry(root, dir, d); if (e) out.push(e) }
    return out.length < MOST
  })
  return out
}
const folders = (root) => { const out = []; walk(root, (dir, d) => { if (d.isDirectory()) out.push(relOf(root, path.join(dir, d.name))); return out.length < MOST }); return out }
/** The projects of a folder and of the folders in it. */
const projects = (root, rel) => { const out = []; walk(inside(root, rel), (dir, d) => { if (d.isFile() && isProject(d.name)) out.push(relOf(root, path.join(dir, d.name))) }); return out }

function mkdir(root, rel, name) {
  const dir = path.join(inside(root, rel), plainName(name))
  if (fs.existsSync(dir)) throw new Error('There is already something with this name.')
  fs.mkdirSync(dir)
  return relOf(root, dir)
}
/** The next three return the full path before and after. */
function rename(root, rel, name) {
  const from = item(root, rel), to = path.join(path.dirname(from), plainName(name) + (fs.statSync(from).isFile() ? EXT : ''))
  // On some systems a change of upper and lower case is still the same file.
  if (fs.existsSync(to) && to.toLowerCase() !== from.toLowerCase()) throw new Error('There is already something with this name.')
  fs.renameSync(from, to)
  return { from, to }
}
function copy(root, rel) {
  const from = item(root, rel)
  if (!fs.statSync(from).isFile()) throw new Error('Only projects can be copied.')
  const to = freePath(path.dirname(from), `${stem(path.basename(from))} copy`)
  fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
  return { from, to }
}
function move(root, rel, into) {
  const from = item(root, rel), dir = inside(root, into), to = path.join(dir, path.basename(from))
  if (to === from) return { from, to }
  if (dir === from || dir.startsWith(from + path.sep)) throw new Error('A folder cannot go into itself.')
  if (!fs.existsSync(dir)) throw new Error('This folder is no longer there.')
  if (fs.existsSync(to)) throw new Error('There is already something with this name in that folder.')
  fs.renameSync(from, to)
  return { from, to }
}
/** Writes next to the file first, so a crash or a full disk never leaves half a project. */
async function write(file, text) {
  const part = path.join(path.dirname(file), `.${path.basename(file)}.part`)
  try {
    await fs.promises.writeFile(part, text)
    await fs.promises.rename(part, file)
  } catch (e) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw e }
}
module.exports = { EXT, inside, item, relOf, plainName, freePath, stem, cleanLook, setLook, list, search, folders, projects, mkdir, rename, copy, move, write }
