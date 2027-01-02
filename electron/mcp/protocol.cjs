const { TOOLS, check } = require('./tools.cjs')

// The Model Context Protocol, as far as a program with tools needs it. Revisions up to 2025 begin with "initialize". Since 2026-07-28 there
// is no beginning: every request names its revision, and the client may ask "server/discover". Both are answered.
const OLD = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], NEW = '2026-07-28'
const VERSION = 'io.modelcontextprotocol/protocolVersion'
const INFO = { name: 'kinetype', title: 'Kinetype', version: '1.0.0' }
const INSTRUCTIONS = 'Kinetype is an editor for typography and motion graphics. It is open on the computer of the user, who sees every change at once and can undo it. '
  + 'Read get_reference "basics" first, then get_project. Before a new design read "design". Build with set_layers in few large steps, place rows, columns and grids with arrange_layers, look at the result with show_frames at several times and check_project, and correct it. For motion graphics with scenes, shapes, charts or custom easing also read "recipes". For video use add_files, then edit_clips. For lyrics use listen_to_music, then set_lyrics, or sync_lyrics if they are already in the project. Keep text inside the canvas. Do not start a new project when the user wants a change to the open one.'
const CAPABILITIES = { tools: {} }

const fail = (id, code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data && { data }) } })
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (s, isError) => ({ content: [{ type: 'text', text: s }], ...(isError && { isError: true }) })

/** Answers one message. `call(name, args)` runs a tool and returns its result. Returns null when there is nothing to answer. */
async function answer(m, call) {
  if (!isObject(m) || m.jsonrpc !== '2.0' || (typeof m.method !== 'string' && !('result' in m) && !('error' in m))) return fail(isObject(m) ? m.id : null, -32600, 'This is not a JSON-RPC message.')
  if (m.id === undefined || typeof m.method !== 'string') return null
  const params = isObject(m.params) ? m.params : {}, asked = isObject(params._meta) ? params._meta[VERSION] : undefined, modern = asked === NEW
  if (asked !== undefined && !modern && !OLD.includes(asked)) return fail(m.id, -32022, `Unsupported protocol version: ${asked}`, { supported: [NEW, ...OLD], requested: String(asked) })
  const ok = (result, fixed) => ({ jsonrpc: '2.0', id: m.id, result: modern ? { ...result, resultType: 'complete', ...(fixed && { ttlMs: 60000, cacheScope: 'private' }), _meta: { 'io.modelcontextprotocol/serverInfo': INFO } } : result })
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: OLD.includes(params.protocolVersion) ? params.protocolVersion : OLD[0], capabilities: CAPABILITIES, serverInfo: INFO, instructions: INSTRUCTIONS })
    // Asked without a revision it is a trial; the answer is the same.
    case 'server/discover': return { jsonrpc: '2.0', id: m.id, result: { resultType: 'complete', supportedVersions: [NEW], capabilities: CAPABILITIES, instructions: INSTRUCTIONS, ttlMs: 60000, cacheScope: 'private', _meta: { 'io.modelcontextprotocol/serverInfo': INFO } } }
    case 'ping': return ok({})
    case 'tools/list': return ok({ tools: TOOLS }, true)
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name)
      if (!tool) return fail(m.id, -32602, `Unknown tool: ${params.name}`)
      const args = params.arguments ?? {}, wrong = check(tool.inputSchema, args)
      // Told as a result, so that the model reads it and tries again.
      if (wrong) return ok(text(wrong, true))
      try { return ok(await call(tool.name, args)) } catch (e) { return ok(text(e.message, true)) }
    }
    default: return fail(m.id, -32601, `Method not found: ${m.method}`)
  }
}
module.exports = { answer, fail, text, NEW, VERSION }
