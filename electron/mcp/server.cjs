const crypto = require('node:crypto')
const http = require('node:http')
const { answer, fail, NEW, VERSION } = require('./protocol.cjs')

const MOST = 20e6
const same = (a, b) => { const h = (s) => crypto.createHash('sha256').update(s).digest(); return crypto.timingSafeEqual(h(a), h(b)) }

/** Listens on this computer only. `key()` is the key that a request has to carry. `call(name, args)` runs a tool. */
function serve({ port, key, call }) {
  // One tool after the other, so that two programs cannot mix their changes.
  let line = Promise.resolve()
  const queued = (name, args) => { const r = line.then(() => call(name, args)); line = r.catch(() => {}); return r }
  const server = http.createServer((req, res) => {
    const send = (status, body, headers = {}) => { res.writeHead(status, { ...(body && { 'Content-Type': 'application/json' }), 'Cache-Control': 'no-store', ...headers }); res.end(body ? JSON.stringify(body) : undefined) }
    const host = String(req.headers.host ?? ''), here = server.address()?.port
    // A web page must not reach this, neither directly nor through a name that points to this computer.
    if (req.headers.origin !== undefined || ![`127.0.0.1:${here}`, `localhost:${here}`].includes(host)) return send(403, fail(null, -32600, 'Not allowed.'))
    if (req.url.split('?')[0] !== '/mcp') return send(404)
    const auth = String(req.headers.authorization ?? '')
    if (!auth.startsWith('Bearer ') || !same(auth.slice(7).trim(), key())) return send(401, fail(null, -32600, 'The key is missing or wrong. Copy it again from File > Connect an AI in Kinetype.'), { 'WWW-Authenticate': 'Bearer' })
    if (req.method !== 'POST') return send(405, null, { Allow: 'POST' })
    const parts = []
    let size = 0
    req.on('data', (d) => { size += d.length; if (size > MOST) { send(413, fail(null, -32600, 'The message is too large.')); req.destroy() } else parts.push(d) })
    req.on('error', () => {})
    req.on('end', async () => {
      if (size > MOST) return
      let m
      try { m = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { return send(400, fail(null, -32700, 'This is not JSON.')) }
      const said = req.headers['mcp-protocol-version'], body = m?.params?._meta?.[VERSION]
      if (said === NEW && body !== undefined && body !== said) return send(400, fail(m.id, -32020, 'The header and the message name different protocol versions.'))
      const a = await answer(m, queued)
      if (!a) send(202)
      else send(a.error ? (a.error.code === -32601 && body === NEW ? 404 : a.error.code === -32022 || a.error.code === -32600 ? 400 : 200) : 200, a)
    })
  })
  return new Promise((ok, no) => {
    server.once('error', no)
    server.listen(port, '127.0.0.1', () => { server.off('error', no); server.on('error', () => {}); ok({ port: server.address().port, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections() }) }) })
  })
}
module.exports = { serve }
