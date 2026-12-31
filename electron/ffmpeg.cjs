const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const binary = () => require('ffmpeg-static').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)

/** Builds the FFmpeg arguments. Frames arrive on stdin as raw RGBA. */
function buildArgs({ format, width, height, fps, alpha }, wav, out) {
  const a = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0']
  if (wav) a.push('-i', wav)
  const bt709 = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
  if (format === 'mp4') a.push(...bt709, '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart')
  else if (format === 'prores') a.push(...bt709, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', alpha ? 'yuva444p10le' : 'yuv444p10le', '-alpha_bits', alpha ? '16' : '0', '-vendor', 'apl0')
  else if (format === 'webm') a.push(...bt709, '-c:v', 'libvpx-vp9', '-crf', '18', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '3', '-pix_fmt', alpha ? 'yuva420p' : 'yuv420p')
  else if (format === 'png') a.push('-c:v', 'png', '-pix_fmt', alpha ? 'rgba' : 'rgb24')
  else throw new Error('Unknown format.')
  if (wav) a.push('-c:a', ...({ mp4: ['aac', '-b:a', '256k'], prores: ['pcm_s16le'], webm: ['libopus', '-b:a', '192k'] }[format]))
  return [...a, out]
}

function startEncoder(o, wav, out) {
  const child = spawn(binary(), buildArgs(o, wav, out), { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
  let log = '', failed = null
  child.stderr.on('data', (d) => { log = (log + d).slice(-4000) })
  child.stdin.on('error', () => {})
  const closed = new Promise((resolve) => {
    child.on('error', (e) => { failed = e; resolve(-1) })
    child.on('close', resolve)
  })
  const fail = () => new Error(`FFmpeg could not write the file. ${failed ? failed.message : log.trim().split('\n').pop() || ''}`.trim())
  const size = o.width * o.height * 4
  return {
    async frame(buf) {
      if (buf.byteLength !== size) throw new Error('Wrong frame size.')
      if (failed || child.exitCode !== null) throw fail()
      if (!child.stdin.write(Buffer.from(buf))) await Promise.race([new Promise((r) => child.stdin.once('drain', r)), closed])
    },
    async finish() {
      child.stdin.end()
      if ((await closed) !== 0) throw fail()
    },
    async cancel() { child.kill(); await closed },
  }
}

const safeName = (s) => String(s).replace(/[\\/:*?"<>|%\u0000-\u001f]+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80) || 'Untitled'
const removeQuietly = (f) => fs.promises.rm(f, { force: true }).catch(() => {})
module.exports = { binary, buildArgs, startEncoder, safeName, removeQuietly }
