import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'
import { AI_GUIDE } from '../src/engine/aiGuide'
import { changeCamera, changeLayers, changeProject, describeLayer, dropLayers } from '../src/engine/ai'
import { parseEase } from '../src/engine/easing'
import { EFFECTS } from '../src/engine/effects'
import { IN_OUT, LOOPS } from '../src/engine/presets'
import { emptyProject, makeText, parseProject, TEMPLATES } from '../src/engine/project'

const require = createRequire(import.meta.url), T = require('../electron/mcp/tools.cjs'), { answer, NEW, VERSION } = require('../electron/mcp/protocol.cjs'), { serve } = require('../electron/mcp/server.cjs')
const schema = (n) => T.TOOLS.find((t) => t.name === n).inputSchema
/** As a call from outside: the arguments are checked first. */
const set = (p, ...layers) => { const e = T.check(schema('set_layers'), { layers }); if (e) throw new Error(e); return changeLayers(p, layers) }

describe('the lists of the tools', () => {
  it('are those of the program', () => {
    expect(T.IN_OUT).toEqual(IN_OUT.map((p) => p.id))
    expect(T.LOOPS).toEqual(LOOPS.map((p) => p.id))
    expect(T.EFFECTS).toEqual(EFFECTS.map((e) => e.id))
    expect(T.TEMPLATES).toEqual(TEMPLATES.map((t) => t.id))
    expect(Object.keys(AI_GUIDE)).toEqual(T.TOPICS)
  })
  it('accept every easing of the program and no other', () => {
    for (const e of [...IN_OUT.map((p) => p.defaults.ease), 'bezier(0.6,-0.2,0.4,1)', 'back(out,1.7)', 'steps(4)', 'elastic(inOut,3,6)']) { expect(e).toMatch(new RegExp(T.EASE)); expect(parseEase(e).family === 'linear').toBe(e === 'linear') }
    for (const e of ['ease-in', 'bouncy', 'back(1.7,out)', 'cubic-bezier(0,0,1,1)']) expect(e).not.toMatch(new RegExp(T.EASE))
  })
  it('have an example in the reference that works', () => {
    const o = set(emptyProject(), ...JSON.parse(/\{"layers"[\s\S]*\]\}/.exec(AI_GUIDE.basics())[0]).layers)
    expect(o.project.layers.map((l) => l.name)).toEqual(['Bar', 'Title', 'Subtitle'])
  })
})

describe('changes by an AI', () => {
  it('add layers with presets, effects and keyframes', () => {
    const { project: p, ids } = set(emptyProject(), { type: 'text', text: 'HI', in: { preset: 'pop', stagger: 0.1 }, loop: 'wave', effects: ['neon'], fill: '#ff0000', x: 5, keyframes: { y: [{ t: 1, v: 0 }, { t: 0, v: -50, ease: 'backOut' }], 'fill.color': [{ t: 0, v: '#00ff00' }] } })
    const l = p.layers[0]
    expect(ids).toEqual([l.id])
    expect(l).toMatchObject({ name: 'HI', end: 5, fill: { color: '#ff0000' }, in: { preset: 'pop', stagger: 0.1, duration: 0.5 }, loop: { preset: 'wave' }, shadow: { color: '#ff0000' } })
    expect(l.tracks.y.map((k) => k.t)).toEqual([0, 1])
    expect(l.tracks['fill.color'][0].v).toBe(0x00ff00)
    expect(parseProject(JSON.stringify(p)).layers[0]).toEqual(JSON.parse(JSON.stringify(l)))
  })
  it('change only what is given, and never the old project', () => {
    const a = emptyProject({ layers: [makeText('A', { in: { ...IN_OUT[0].defaults, preset: 'fade', order: 'center', amount: 2, from: null } })] }), kept = JSON.stringify(a), id = a.layers[0].id
    const b = set(a, { id, in: { preset: 'fade', duration: 2 }, size: 99 }).project.layers[0]
    expect(b).toMatchObject({ text: 'A', size: 99, in: { order: 'center', amount: 2, duration: 2 } })
    expect(JSON.stringify(a)).toBe(kept)
  })
  it('say what is wrong', () => {
    const p = emptyProject({ layers: [makeText('A', { id: 'a', locked: true }), makeText('B', { id: 'b' })] })
    expect(() => set(p, { id: 'a', x: 1 })).toThrow(/locked/)
    expect(() => dropLayers(p, ['a'])).toThrow(/locked/)
    expect(() => set(p, { id: 'zz', x: 1 })).toThrow(/no layer/)
    expect(() => set(p, { id: 'b', w: 5 })).toThrow(/has no "w"/)
    expect(() => set(p, { id: 'b', start: 9 })).toThrow(/after the start/)
    expect(() => set(p, { id: 'b', keyframes: { 'shadow.blur': [{ t: 0, v: 1 }] } })).toThrow(/switched off/)
    expect(() => set(p, { id: 'b', keyframes: { nope: [{ t: 0, v: 1 }] } })).toThrow(/cannot have keyframes/)
    expect(() => set(p, { id: 'b', keyframes: { x: [{ t: 0, v: '#ffffff' }] } })).toThrow(/numbers/)
    expect(() => set(p, { id: 'b', code: { source: 'x = = 2' } })).toThrow(/line 1/)
    expect(() => set(p, { id: 'b', more: [{ phase: 'loop', motion: 'pop' }] })).toThrow(/not a preset/)
    expect(() => set(p, { type: 'image', asset: 'none' })).toThrow(/add_files/)
    expect(set(p, { id: 'b', keyframes: { x: [{ t: 0, v: 1 }] } }).project.layers[1].tracks.x).toHaveLength(1)
  })
  it('find a mask in the same call, and move layers in front', () => {
    const p = set(emptyProject(), { type: 'shape', name: 'Color', mask: { layer: 'Window' } }, { type: 'text', name: 'Window', text: 'W', to: 'back' }).project
    expect(p.layers.map((l) => l.name)).toEqual(['Window', 'Color'])
    expect(p.layers[1].mask).toEqual({ row: p.layers[0].row, invert: false })
    expect(() => set(emptyProject(), { type: 'text', name: 'Me', text: 'a', mask: { layer: 'Me' } })).toThrow(/own mask/)
  })
  it('describe a layer so that it can be made again', () => {
    for (const t of TEMPLATES) {
      const p = t.make()
      for (const l of p.layers) {
        const { id: _i, mask: _m, ...d } = JSON.parse(JSON.stringify(describeLayer(p, l))), again = set(emptyProject({ duration: p.duration }), d).project.layers[0]
        const plain = (x) => JSON.parse(JSON.stringify({ ...x, id: 0, row: 0, mask: 0, path: x.path && { ...x.path, points: 0 } }), (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))
        expect(plain(again), `${t.id} ${l.name}`).toEqual(plain(l))
      }
    }
  })
  it('draw a path in pixels', () => {
    const l = set(emptyProject(), { shape: 'path', closed: false, nodes: [{ x: -100, y: 0 }, { x: 300, y: 50 }] }).project.layers[0]
    expect(l).toMatchObject({ w: 400, h: 50, fill: null, props: { x: 100, y: 25 } })
  })
  it('set the project, the beat and the camera', () => {
    const { project: p } = changeProject(emptyProject(), { width: 1080, background: { color2: '#ff0000', pattern: { kind: 'rays' } }, beat: { parts: [{ bpm: 90, at: 2 }, { bpm: 120 }] }, keyframes: { 'look.grain': [{ t: 0, v: 0 }, { t: 1, v: 1 }] } })
    expect(p).toMatchObject({ width: 1080, height: 1080, background: { type: 'gradient', pattern: { kind: 'rays', size: 80 } }, tempo: { parts: [{ at: 0, bpm: 120 }, { at: 2, bpm: 90 }] } })
    expect(() => changeProject(p, { keyframes: { x: [{ t: 0, v: 1 }] } })).toThrow(/no keyframes/)
    expect(changeCamera(p, { move: { kind: 'push' } }).project.camera.tracks.zoom).toHaveLength(2)
    expect(changeCamera(p, { reset: true, zoom: 2 }).project.camera).toMatchObject({ props: { zoom: 2 }, tracks: {} })
    expect(() => changeCamera(emptyProject(), { move: { kind: 'beats' } })).toThrow(/needs a beat/)
    expect(() => changeCamera(p, { keyframes: { scale: [{ t: 0, v: 1 }] } })).toThrow(/no "scale"/)
  })
})

describe('the protocol', () => {
  const ask = (method, params, id = 1) => answer({ jsonrpc: '2.0', id, method, params }, async (name, args) => { if (name === 'undo') throw new Error('nothing'); return { content: [{ type: 'text', text: JSON.stringify([name, args]) }] } })
  it('answers the revisions before 2026', async () => {
    expect((await ask('initialize', { protocolVersion: '2025-06-18' })).result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} } })
    expect((await ask('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion).toBe('2025-11-25')
    expect((await ask('tools/list')).result.tools).toHaveLength(T.TOOLS.length)
    expect(await answer({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBe(null)
    expect((await ask('nope')).error.code).toBe(-32601)
    expect((await answer([])).error.code).toBe(-32600)
  })
  it('answers the revision of 2026', async () => {
    const _meta = { [VERSION]: NEW }
    expect((await ask('server/discover', { _meta })).result).toMatchObject({ resultType: 'complete', supportedVersions: [NEW] })
    expect((await ask('tools/list', { _meta })).result).toMatchObject({ resultType: 'complete', cacheScope: 'private' })
    expect((await ask('tools/list', { _meta: { [VERSION]: '2030-01-01' } })).error).toMatchObject({ code: -32022, data: { supported: expect.arrayContaining([NEW]) } })
  })
  it('gives mistakes back as results', async () => {
    expect((await ask('tools/call', { name: 'play', arguments: { time: 'x' } })).result).toMatchObject({ isError: true })
    expect((await ask('tools/call', { name: 'undo' })).result).toMatchObject({ isError: true, content: [{ text: 'nothing' }] })
    expect((await ask('tools/call', { name: 'constructor' })).error.code).toBe(-32602)
  })
})

describe('the extension for Claude Desktop', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib'), { spawn } = require('node:child_process'), { bundle } = require('../electron/mcp/bundle.cjs')
  const unzip = (b) => { const out = {}; for (let at = 0; b.readUInt32LE(at) === 0x04034b50;) { const size = b.readUInt32LE(at + 18), n = b.readUInt16LE(at + 26), name = b.toString('utf8', at + 30, at + 30 + n), data = zlib.inflateRawSync(b.subarray(at + 30 + n, at + 30 + n + size)); expect(zlib.crc32(data)).toBe(b.readUInt32LE(at + 14)); out[name] = data; at += 30 + n + size } return out }
  it('holds all it needs, and is always the same', () => {
    const files = unzip(bundle('1.2.3')), m = JSON.parse(files['manifest.json'])
    expect(Object.keys(files)).toEqual(['manifest.json', 'icon.png', 'server/bridge.cjs', 'server/protocol.cjs', 'server/tools.cjs'])
    expect(m).toMatchObject({ version: '1.2.3', server: { entry_point: 'server/bridge.cjs' } })
    expect(m.tools.map((t) => t.name)).toEqual(T.TOOLS.map((t) => t.name))
    expect(bundle('1.2.3').equals(bundle('1.2.3'))).toBe(true)
  })
  it('runs alone, finds the settings and uses the tools of the open program', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetype-')), files = unzip(bundle('1.2.3')), env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: '', XDG_CONFIG_HOME: '' }
    for (const [n, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(home, 'ext', n)), { recursive: true }); fs.writeFileSync(path.join(home, 'ext', n), d) }
    const set = path.join(home, process.platform === 'win32' ? 'AppData/Roaming' : process.platform === 'darwin' ? 'Library/Application Support' : '.config', 'Kinetype', 'mcp.json')
    const p = spawn(process.execPath, [path.join(home, 'ext/server/bridge.cjs'), '--find'], { env }), waiting = []
    require('node:readline').createInterface({ input: p.stdout }).on('line', (l) => waiting.shift()(JSON.parse(l)))
    const ask = (method, params) => new Promise((ok) => { waiting.push(ok); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`) }), play = () => ask('tools/call', { name: 'play', arguments: {} })
    let s
    try {
      expect((await ask('tools/list')).result.tools).toHaveLength(T.TOOLS.length)
      expect((await play()).result.content[0].text).toMatch(/not found on this computer/)
      s = await serve({ port: 0, key: () => 'k'.repeat(40), call: async (name) => ({ content: [{ type: 'text', text: `did ${name}` }] }) })
      fs.mkdirSync(path.dirname(set), { recursive: true }); fs.writeFileSync(set, JSON.stringify({ on: true, port: s.port, key: 'k'.repeat(40) }))
      expect((await play()).result.content[0].text).toBe('did play')
      expect((await ask('tools/list')).result.tools).toHaveLength(T.TOOLS.length)
      await s.close(); s = null
      expect((await play()).result.content[0].text).toMatch(/not open/)
      expect((await ask('tools/list')).result.tools).toHaveLength(T.TOOLS.length)
    } finally { p.kill(); await s?.close(); fs.rmSync(home, { recursive: true, force: true }) }
  })
})

describe('the server', () => {
  let s
  afterEach(() => s?.close())
  it('lets in only programs with the key, and no web pages', async () => {
    let running = 0, most = 0
    s = await serve({ port: 0, key: () => 'k'.repeat(40), call: async () => { most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 15)); running--; return { content: [] } } })
    const go = (headers = {}, body = '{"jsonrpc":"2.0","id":1,"method":"ping"}', method = 'POST') => fetch(`http://127.0.0.1:${s.port}/mcp`, { method, headers, ...(method === 'POST' && { body }) }), key = { Authorization: `Bearer ${'k'.repeat(40)}` }
    expect((await go()).status).toBe(401)
    expect((await go({ Authorization: 'Bearer wrong' })).status).toBe(401)
    expect((await go({ ...key, Origin: 'https://example.com' })).status).toBe(403)
    expect((await go(key, undefined, 'GET')).status).toBe(405)
    expect((await go(key, '{')).status).toBe(400)
    expect((await go(key, '{"jsonrpc":"2.0","method":"notifications/initialized"}')).status).toBe(202)
    expect(await (await go(key)).json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} })
    const status = await new Promise((ok) => require('node:http').get({ host: '127.0.0.1', port: s.port, path: '/mcp', headers: { ...key, Host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode) }))
    expect(status).toBe(403)
    await Promise.all([1, 2, 3].map(() => go(key, '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"play","arguments":{}}}')))
    expect(most).toBe(1)
  })
})
