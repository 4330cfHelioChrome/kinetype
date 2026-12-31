const fs = require('node:fs')
const path = require('node:path')
const { pipeline } = require('node:stream/promises')

// The same file format as in src/engine/pack.ts: text, videos, and 24 bytes that tell where the text ends.
const END = 24, MARK = 'KINETYPE-VIDEOS1', KEY = /^video:([a-z0-9-]{8,40})$/
const ending = (textBytes) => { const b = Buffer.alloc(END); b.write(MARK, 'latin1'); b.writeBigUInt64BE(BigInt(textBytes), 16); return b }

/** Writes next to the file first, so a crash or a full disk never leaves half a project. `videos` are files on the disk. */
async function write(file, text, videos = []) {
  const part = path.join(path.dirname(file), `.${path.basename(file)}.part`)
  try {
    await fs.promises.writeFile(part, text)
    if (videos.length) {
      const size = (await fs.promises.stat(part)).size
      for (const v of videos) await pipeline(fs.createReadStream(v, { highWaterMark: 1 << 20 }), fs.createWriteStream(part, { flags: 'a' }))
      await fs.promises.appendFile(part, ending(size))
    }
    await fs.promises.rename(part, file)
  } catch (e) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw e }
}
/** Reads the text. `store(key)` tells where a video belongs; those that are not there yet are taken out of the file. */
async function read(file, store) {
  const { size } = await fs.promises.stat(file), h = await fs.promises.open(file, 'r')
  let text = 0
  try {
    if (size > END) {
      const b = Buffer.alloc(END)
      await h.read(b, 0, END, size - END)
      if (b.toString('latin1', 0, 16) === MARK) text = Number(b.readBigUInt64BE(16))
    }
    if (!text) return await fs.promises.readFile(file, 'utf8')
    if (text > size - END) throw new Error('This project file is not complete.')
    const b = Buffer.alloc(text)
    for (let at = 0; at < text;) { const { bytesRead } = await h.read(b, at, text - at, at); if (!bytesRead) throw new Error('This project file is not complete.'); at += bytesRead }
    const out = b.toString('utf8'), seen = new Set()
    let at = text, assets
    try { assets = Object.values(JSON.parse(out).assets ?? {}) } catch { throw new Error('This file is not a Kinetype project.') }
    for (const a of assets) {
      if (a?.kind !== 'video' || !KEY.test(a.data) || seen.has(a.data)) continue
      seen.add(a.data)
      if (!Number.isSafeInteger(a.size) || a.size <= 0 || at + a.size > size - END) throw new Error('This project file is not complete.')
      const to = store(a.data)
      if ((await fs.promises.stat(to).catch(() => null))?.size !== a.size) {
        await fs.promises.mkdir(path.dirname(to), { recursive: true })
        await pipeline(fs.createReadStream(file, { start: at, end: at + a.size - 1, highWaterMark: 1 << 20 }), fs.createWriteStream(to + '.part'))
        await fs.promises.rename(to + '.part', to)
      }
      at += a.size
    }
    return out
  } finally { await h.close() }
}
module.exports = { write, read, KEY }
