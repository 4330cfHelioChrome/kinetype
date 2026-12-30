// For programs that start their tools themselves and talk over stdin and stdout, such as Claude Desktop. Kinetype copies this folder
// next to its settings. The bridge reads there how to reach the open program, so no key has to be written anywhere else.
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const readline = require('node:readline')
const { answer, fail } = require('./protocol.cjs')

const SETTINGS = path.join(__dirname, '..', 'mcp.json')
function send(body, { port, key }) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${key}`, 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8'))) } catch { no(new Error('Kinetype gave no usable answer.')) } })
      res.on('error', no)
    })
    r.on('error', no)
    r.end(body)
  })
}
let next = 1
async function call(name, args) {
  let s
  try { s = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) } catch { s = {} }
  if (!s.on) throw new Error('The AI connection is off. Ask the user to open Kinetype and switch it on under File > Connect an AI.')
  let r
  try { r = await send(JSON.stringify({ jsonrpc: '2.0', id: next++, method: 'tools/call', params: { name, arguments: args } }), s) } catch (e) {
    throw new Error(e.code === 'ECONNREFUSED' ? 'Kinetype is not open. Ask the user to start it, then try again.' : `Kinetype did not answer: ${e.message}`)
  }
  if (r.error) throw new Error(r.error.message)
  return r.result
}
const write = (m) => process.stdout.write(JSON.stringify(m) + '\n')
let open = 0, ended = false
const leave = () => { if (ended && !open) process.exit(0) }
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  if (!line.trim()) return
  let m
  try { m = JSON.parse(line) } catch { write(fail(null, -32700, 'This is not JSON.')); return }
  open++
  const a = await answer(m, call)
  if (a) write(a)
  open--
  leave()
}).on('close', () => { ended = true; leave() })
