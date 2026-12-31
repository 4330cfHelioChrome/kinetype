// The bridge between stdin and stdout and the open program. It passes every request on, so the program that is installed decides which
// tools there are and what they accept. It reads in the settings of Kinetype how to reach it, so no key has to be written anywhere else.
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const readline = require('node:readline')

const FILES = ['protocol.cjs', 'tools.cjs']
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

/** `homes` are the folders in which the settings of Kinetype may be. */
exports.run = (homes) => {
  /** Read every time: the user can switch the connection or change the key while this runs. */
  const settings = () => {
    for (const d of homes) try { return JSON.parse(fs.readFileSync(path.join(d, 'mcp.json'), 'utf8')) } catch { /* not here */ }
    return null
  }
  /** What answers while the program is closed: the list that it left behind, or the one that came with this file. */
  let known = null
  const local = () => {
    if (!known) for (const d of [...homes.map((h) => path.join(h, 'mcp')), __dirname]) try {
      // resolve() follows links, as the cache does.
      for (const f of FILES) delete require.cache[require.resolve(path.join(d, f))]
      known = require(path.join(d, 'protocol.cjs'))
      break
    } catch { /* not here, or being written */ }
    return known
  }
  const write = (m) => process.stdout.write(JSON.stringify(m) + '\n')

  let greeted = false
  async function handle(line) {
    let m
    try { m = JSON.parse(line) } catch { return local().fail(null, -32700, 'This is not JSON.') }
    const s = settings(), tool = m?.method === 'tools/call'
    let why = !s ? 'Kinetype was not found on this computer, or its AI connection was never switched on. Ask the user to install the desktop edition from https://4330cfheliochrome.github.io/kinetype/download.html, open it and switch on File > Connect an AI.'
      : 'The AI connection is off. Ask the user to open Kinetype and switch it on under File > Connect an AI.'
    let a = null
    // Only requests have an answer.
    if (s?.on && m?.id != null && typeof m.method === 'string') try {
      const r = await send(line, s, tool ? 0 : 2000)
      // Without the id it is about the connection, not about the request: a wrong key, for example.
      if (r.id === m.id) a = r; else why = r.error?.message ?? 'Kinetype gave no usable answer.'
    } catch (e) { why = e.code === 'ECONNREFUSED' ? 'Kinetype is not open. Ask the user to start it, then try again.' : `Kinetype did not answer: ${e.message}` }
    a ??= await local().answer(m, () => { throw new Error(why) })
    if (m?.method === 'initialize' && a?.result?.capabilities?.tools) { greeted = true; a.result.capabilities = { ...a.result.capabilities, tools: { ...a.result.capabilities.tools, listChanged: true } } }
    return a
  }

  // An updated program writes its new list when it starts. Then the AI program is told to ask for it again.
  for (const d of homes) fs.watchFile(path.join(d, 'mcp', 'tools.cjs'), { interval: 3000, persistent: false }, (now, before) => {
    if (!now.mtimeMs || now.mtimeMs === before.mtimeMs) return
    known = null
    if (greeted) write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })
  })

  let open = 0, ended = false
  const leave = () => { if (ended && !open) process.exit(0) }
  readline.createInterface({ input: process.stdin }).on('line', async (line) => {
    if (!line.trim()) return
    open++
    const a = await handle(line)
    if (a) write(a)
    open--
    leave()
  }).on('close', () => { ended = true; leave() })
}
