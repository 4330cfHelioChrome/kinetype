// For programs that start their tools themselves and talk over stdin and stdout, such as Claude Desktop. It reads in the settings of
// Kinetype how to reach the open program, so no key has to be written anywhere else. Kinetype copies this folder next to its
// settings. In the file for Claude Desktop (bundle.cjs) it is somewhere else and is told with --find to look for them.
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const readline = require('node:readline')
const { answer, fail } = require('./protocol.cjs')

function places() {
  if (!process.argv.includes('--find')) return [path.join(__dirname, '..')]
  const home = (...p) => path.join(os.homedir(), ...p), { APPDATA, XDG_CONFIG_HOME } = process.env
  const dirs = process.platform === 'win32' ? [APPDATA, home('AppData', 'Roaming')] : process.platform === 'darwin' ? [home('Library', 'Application Support')] : [XDG_CONFIG_HOME, home('.config')]
  return dirs.filter(Boolean).map((d) => path.join(d, 'Kinetype'))
}
/** Read every time: the user can switch the connection or change the key while this runs. */
function settings() {
  for (const d of places()) try { return JSON.parse(fs.readFileSync(path.join(d, 'mcp.json'), 'utf8')) } catch { /* not here */ }
  return null
}
function send(body, { port, key }, wait = 0) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${key}`, 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8'))) } catch { no(new Error('Kinetype gave no usable answer.')) } })
      res.on('error', no)
    })
    r.on('error', no)
    if (wait) r.setTimeout(wait, () => r.destroy(new Error('no answer')))
    r.end(body)
  })
}
let next = 1
async function call(name, args) {
  const s = settings()
  if (!s) throw new Error('Kinetype was not found on this computer, or its AI connection was never switched on. Ask the user to install the desktop edition from https://4330cfheliochrome.github.io/kinetype/download.html, open it and switch on File > Connect an AI.')
  if (!s.on) throw new Error('The AI connection is off. Ask the user to open Kinetype and switch it on under File > Connect an AI.')
  let r
  try { r = await send(JSON.stringify({ jsonrpc: '2.0', id: next++, method: 'tools/call', params: { name, arguments: args } }), s) } catch (e) {
    throw new Error(e.code === 'ECONNREFUSED' ? 'Kinetype is not open. Ask the user to start it, then try again.' : `Kinetype did not answer: ${e.message}`)
  }
  if (r.error) throw new Error(r.error.message)
  return r.result
}
/** The open program knows its tools best: this file can be older. */
async function tools(line) {
  const s = settings()
  if (!s?.on) return null
  try { const r = await send(line, s, 2000); return Array.isArray(r.result?.tools) ? r : null } catch { return null }
}
const write = (m) => process.stdout.write(JSON.stringify(m) + '\n')
let open = 0, ended = false
const leave = () => { if (ended && !open) process.exit(0) }
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  if (!line.trim()) return
  let m
  try { m = JSON.parse(line) } catch { write(fail(null, -32700, 'This is not JSON.')); return }
  open++
  const a = (m?.method === 'tools/list' && await tools(line)) || await answer(m, call)
  if (a) write(a)
  open--
  leave()
}).on('close', () => { ended = true; leave() })
