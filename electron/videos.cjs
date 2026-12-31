const { app } = require('electron')
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { Readable } = require('node:stream')
const { binary, removeQuietly } = require('./ffmpeg.cjs')
const { KEY } = require('./pack.cjs')

// The videos of the open project as files. They are copies, so moving or deleting the original breaks no project.
const DIR = () => path.join(app.getPath('userData'), 'videos')
const pathOf = (key) => { const m = KEY.exec(String(key)); if (!m) throw new Error('Not allowed.'); return path.join(DIR(), m[1]) }
exports.pathOf = pathOf
const running = new Set()
app.on('quit', () => { for (const c of running) c.kill() })

/** Copies a file into the store. Where the disk can, the copy takes no room and no time. */
exports.add = async (file) => {
  if (!path.isAbsolute(String(file)) || !(await fs.promises.stat(file)).isFile()) throw new Error('This file cannot be read.')
  const key = `video:${crypto.randomUUID()}`, to = pathOf(key)
  await fs.promises.mkdir(DIR(), { recursive: true })
  try { await fs.promises.copyFile(file, to, fs.constants.COPYFILE_FICLONE) } catch (e) { await removeQuietly(to); throw e.code === 'ENOSPC' ? new Error('There is not enough room on the disk for this video.') : e }
  return key
}
/** Makes a file that the program can play out of nearly any other. */
async function convert(key) {
  const from = pathOf(key), next = `video:${crypto.randomUUID()}`, to = pathOf(next)
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', from, '-map', '0:v:0?', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-f', 'mp4', to]
  const child = spawn(binary(), args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
  running.add(child)
  let log = ''
  child.stderr.on('data', (d) => { log = (log + d).slice(-2000) })
  const code = await new Promise((ok) => { child.on('error', () => ok(-1)); child.on('close', ok) })
  running.delete(child)
  await removeQuietly(from)
  if (code !== 0) { await removeQuietly(to); throw new Error(`This file cannot be read as a video. ${log.trim().split('\n').pop() ?? ''}`.trim()) }
  return next
}

/** Hands a file to the page. Players and decoders ask for parts of it. */
exports.serve = async (req, name) => {
  let file, size
  try { file = pathOf(`video:${name}`); size = (await fs.promises.stat(file)).size } catch { return new Response('Not found', { status: 404 }) }
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? ''), start = m ? Number(m[1]) : 0, end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (start > end) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }) }
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: m ? 206 : 200, headers: head })
}

exports.init = (handle) => {
  /** The preload script takes the path from the file itself, not from the page. */
  handle('videoAdd', exports.add)
  handle('videoConvert', convert)
  handle('videoSize', async (key) => (await fs.promises.stat(pathOf(key)).catch(() => null))?.size ?? null)
  handle('videoClean', async (keys) => {
    const keep = new Set(keys.map((k) => path.basename(pathOf(k))))
    for (const f of await fs.promises.readdir(DIR()).catch(() => [])) if (!keep.has(f)) await removeQuietly(path.join(DIR(), f))
  })
}
