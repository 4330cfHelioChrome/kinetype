import { createRequire } from 'node:module'
import { afterEach, describe, expect, vi, it } from 'vitest'
import { viewAt } from '../src/engine/camera'
import { TRANSITIONS } from '../src/engine/clip'
import { propAt } from '../src/engine/keyframes'
import { sample, scaleNodes, toDrawing } from '../src/engine/pen'
import { COVERS, makeCover } from '../src/engine/scenes'
import { arrangeLayers, restBounds } from '../src/engine/arrange'
import { taste } from '../src/engine/taste'
import { AI_GUIDE, PALETTES } from '../src/engine/aiGuide'
import { changeCamera, changeLayers, changeProject, describeLayer, dropLayers, editClips } from '../src/engine/ai'
import { parseEase } from '../src/engine/easing'
import { EFFECTS } from '../src/engine/effects'
import { IN_OUT, LOOPS } from '../src/engine/presets'
import { emptyProject, makeText, parseProject, TEMPLATES } from '../src/engine/project'

const require = createRequire(import.meta.url), T = require('../electron/mcp/tools.cjs'), { answer, NEW, VERSION } = require('../electron/mcp/protocol.cjs'), { serve } = require('../electron/mcp/server.cjs')
const schema = (n) => T.TOOLS.find((t) => t.name === n).inputSchema
/** Whether a point lies inside a drawing. */
const inShape = (p, x, y) => { let odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd; return odd }
/** As a call from outside: the arguments are checked first. */
const set = (p, ...layers) => { const e = T.check(schema('set_layers'), { layers }); if (e) throw new Error(e); return changeLayers(p, layers) }

describe('the lists of the tools', () => {
  it('are those of the program', () => {
    expect(T.IN_OUT).toEqual(IN_OUT.map((p) => p.id))
    expect(T.LOOPS).toEqual(LOOPS.map((p) => p.id))
    expect(T.EFFECTS).toEqual(EFFECTS.map((e) => e.id))
    expect(T.TEMPLATES).toEqual(TEMPLATES.map((t) => t.id))
    expect(Object.keys(AI_GUIDE)).toEqual(T.TOPICS)
    expect(T.CLIP_PRESETS).toEqual(TRANSITIONS.map(([id]) => id))
    expect(T.COVERS).toEqual(COVERS.map(([id]) => id))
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
    expect(Object.keys(files)).toEqual(['manifest.json', 'icon.png', 'server/bridge.cjs', 'server/run.cjs', 'server/protocol.cjs', 'server/tools.cjs'])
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

describe('an extension that is older than the program', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawn } = require('node:child_process'), { PARTS } = require('../electron/mcp/bundle.cjs')
  it('has the new tools, passes them on, and tells about an update while it runs', async () => {
    const real = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetype-')), home = path.join(real, 'link'), from = path.join(import.meta.dirname, '../electron/mcp'), kt = path.join(home, process.platform === 'win32' ? 'AppData/Roaming' : process.platform === 'darwin' ? 'Library/Application Support' : '.config', 'Kinetype')
    /** A version of the files that knows only some tools. */
    const put = (dir, without) => { fs.mkdirSync(dir, { recursive: true }); for (const f of PARTS) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(from, f), 'utf8').replace(/^module\.exports = \{ TOOLS,/m, `TOOLS.splice(0, TOOLS.length, ...TOOLS.filter((t) => !${JSON.stringify(without)}.includes(t.name)))\nmodule.exports = { TOOLS,`)) }
    // Reached through a link, as the folders of some computers are.
    fs.mkdirSync(path.join(real, 'home')); fs.symlinkSync(path.join(real, 'home'), home, 'junction')
    put(path.join(home, 'ext'), ['play', 'edit_clips'])
    // The program is not installed in this version yet: its copy has no run.cjs, as before 0.17.1.
    put(path.join(kt, 'mcp'), ['edit_clips']); fs.rmSync(path.join(kt, 'mcp/run.cjs')); fs.writeFileSync(path.join(kt, 'mcp/bridge.cjs'), 'throw 1')
    const p = spawn(process.execPath, [path.join(home, 'ext/bridge.cjs'), '--find'], { env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: '', XDG_CONFIG_HOME: '' } }), waiting = [], told = []
    require('node:readline').createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); if (m.id === undefined) told.push(m.method); else waiting.shift()(m) })
    const ask = (method, params) => new Promise((ok) => { waiting.push(ok); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`) }), names = async () => (await ask('tools/list')).result.tools.map((t) => t.name)
    const cut = () => ask('tools/call', { name: 'edit_clips', arguments: { steps: [{ do: 'remove', id: 'a' }] } })
    let s
    try {
      expect((await ask('initialize', { protocolVersion: '2025-06-18' })).result.capabilities.tools.listChanged).toBe(true)
      expect(await names()).toContain('play'); expect(await names()).not.toContain('edit_clips')
      s = await serve({ port: 0, key: () => 'k'.repeat(40), call: async (name) => ({ content: [{ type: 'text', text: `did ${name}` }] }) })
      const set = (key) => fs.writeFileSync(path.join(kt, 'mcp.json'), JSON.stringify({ on: true, port: s.port, key }))
      set('k'.repeat(40))
      expect((await cut()).result.content[0].text).toBe('did edit_clips')
      set('x'.repeat(40))
      expect((await ask('tools/call', { name: 'undo', arguments: {} })).result).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('key') }] })
      await s.close(); s = null
      expect(told).toEqual([])
      put(path.join(kt, 'mcp'), [])
      await vi.waitFor(() => expect(told).toEqual(['notifications/tools/list_changed']), { timeout: 8000, interval: 100 })
      expect(await names()).toContain('edit_clips')
      expect((await cut()).result.content[0].text).toMatch(/not open/)
    } finally { p.kill(); await s?.close(); fs.rmSync(real, { recursive: true, force: true }) }
  }, 15000)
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

describe('recipes', () => {
  const examples = AI_GUIDE.recipes().split('\n').filter((l) => l.startsWith('[{')).map((l) => JSON.parse(l))
  it('work as they are written', () => { expect(examples.length).toBe(4); for (const e of examples) expect(set(emptyProject(), ...e).notes).toEqual([]) })
  it('keep the tip at the end of the line', () => {
    const l = set(emptyProject(), ...examples[1]).project.layers[1]
    expect([l.tracks.x[0].v, l.tracks.y[0].v, l.tracks.x.at(-1).v, l.tracks.y.at(-1).v]).toEqual([-600, 200, 600, -200])
    const mid = l.tracks.x[Math.floor(l.tracks.x.length / 2)], y = l.tracks.y[Math.floor(l.tracks.y.length / 2)]
    expect(Math.abs(mid.v) + Math.abs(y.v)).toBeLessThan(60)
  })
})
describe('scenes', () => {
  it('are covered completely at the moment of the change', () => {
    for (const [width, height] of [[1920, 1080], [1080, 1920]]) for (const kind of T.COVERS) for (const angle of [0, 30, 90, 180, -120]) for (const shape of ['ellipse', 'star', 'heart', 'cross', 'triangle']) for (const colors of [['#ff0000'], ['#ff0000', '#00ff00', '#0000ff']]) {
      if (kind !== 'iris' && shape !== 'ellipse') continue
      const layers = makeCover(emptyProject({ width, height }), { kind, time: 2, duration: 1, colors, angle, shape }), at = (l, k) => propAt(l, k, 2 - l.start)
      // Worked out once for each layer: there are many points to look at.
      const seen = layers.map((l) => { const a = (-at(l, 'rotation') * Math.PI) / 180, d = l.shape === 'rect' ? null : toDrawing(l); return { l, s: at(l, 'scale'), cx: at(l, 'x'), cy: at(l, 'y'), cos: Math.cos(a), sin: Math.sin(a), way: d && sample(scaleNodes(d.nodes, d.w, d.h), true) } })
      for (let i = 0; i < 400; i++) {
        const X = ((i % 20) / 19 - 0.5) * width, Y = (Math.floor(i / 20) / 19 - 0.5) * height
        const covered = seen.some(({ l, s, cx, cy, cos, sin, way }) => {
          const dx = (X - cx) / s, dy = (Y - cy) / s, x = dx * cos - dy * sin, y = dx * sin + dy * cos
          return way ? inShape(way, x, y) : Math.abs(x) <= l.w / 2 && Math.abs(y) <= l.h / 2
        })
        if (!covered) throw new Error(`${kind} ${angle} ${shape} ${width}: ${X}, ${Y} is free`)
      }
      for (const l of layers) expect(l.start).toBeGreaterThanOrEqual(1.49)
    }
  })
})
describe('editing clips by an AI', () => {
  const asset = { name: 'a.mp4', kind: 'video', data: 'video:abcdefgh1234', size: 9, type: 'video/mp4', length: 10, w: 1920, h: 1080, sound: true }
  let n = 0
  const id = () => `n${n++}`, edit = (p, ...steps) => { const e = T.check(schema('edit_clips'), { steps }); if (e) throw new Error(e); return editClips(p, steps, id) }
  const base = () => { const o = set(emptyProject({ duration: 1, assets: { v: asset } }), { type: 'video', asset: 'v', name: 'A' }, { type: 'video', asset: 'v', name: 'B', start: 10, end: 14 }); return { p: o.project, a: o.ids[0], b: o.ids[1] } }
  const row = (p, name) => p.layers.filter((l) => l.name === name).map((l) => [l.start, l.end, l.trim ?? 0])
  it('splits, takes parts out and closes the gap', () => {
    const { p, a, b } = base(), joined = edit(p, { do: 'join', ids: [a, b] }).project, cut = edit(joined, { do: 'cut', id: a, from: 2, to: 5 }).project
    expect(row(cut, 'A')).toEqual([[0, 2, 0], [2, 7, 5]]); expect(row(cut, 'B')).toEqual([[7, 11, 0]])
    expect(row(edit(p, { do: 'split', id: a, times: [3, 1] }).project, 'A')).toEqual([[0, 1, 0], [1, 3, 1], [3, 10, 3]])
    expect(row(edit(joined, { do: 'speed', id: a, speed: 2 }).project, 'B')).toEqual([[5, 9, 0]])
    expect(row(edit(joined, { do: 'transition', ids: [a], preset: 'wipe', seconds: 1 }).project, 'B')).toEqual([[9, 13, 0]])
  })
  it('explains what is wrong', () => {
    const { p, a, b } = base()
    expect(() => edit(p, { do: 'split', id: a, time: 40 })).toThrow('lasts from 0 to 10')
    expect(() => edit(p, { do: 'transition', id: a })).toThrow('join')
    expect(() => edit(p, { do: 'speed', id: b })).toThrow('"speed" is missing')
  })
})
describe('a flight as one scene', () => {
  it('leaves the camera alone before and after, and keeps the order', () => {
    const o = set(emptyProject({ duration: 10 }), ...[0, 1, 2].map((i) => ({ type: 'shape', shape: 'rect', w: 100, h: 100, x: i * 1000, start: 3, end: 8 }))), order = [o.ids[2], o.ids[0], o.ids[1]]
    const p = changeCamera(o.project, { flight: { layers: order, to: 8 } }).project, x = (t) => viewAt(p.camera, t)
    for (const t of [0, 2.9, 8.05, 9.9]) expect(x(t)).toMatchObject({ x: 0, zoom: 1 })
    expect([3.1, 5.5, 7.8].map((t) => Math.round(x(t).x))).toEqual([2000, 0, 1000])
    for (const k of Object.values(p.camera.tracks)) k.forEach((q, i) => i && expect(q.t).toBeGreaterThan(k[i - 1].t))
  })
})

describe('the list of the tools in the memory of the AI', () => {
  it('stays short, but everything is checked', () => {
    expect(JSON.stringify(T.TOOLS).length).toBeLessThan(44000)
    const say = (name, args) => T.check(schema(name), args)
    expect(say('set_lyrics', { lines: ['a'], style: { font: 'Anton', loop: 'karaoke', out: { preset: 'fade' } } })).toBe(null)
    expect(say('set_lyrics', { lines: ['a'], style: { fnt: 'Anton' } })).toMatch(/style: "fnt" is not known/)
    expect(say('set_layers', { layers: [{ text: 'a', out: 'nope' }] })).toMatch(/"nope" is not known/)
    expect(say('set_layers', { layers: [{ text: 'a', fill: 'red' }] })).toMatch(/"red" does not fit/)
    expect(say('set_layers', { layers: [{ text: 'a', x: 1e9 }] })).toMatch(/must be from/)
    expect(say('set_layers', { layers: [{ text: 'a' }], defaults: { in: 'pop', size: 'big' } })).toMatch(/defaults.size must be/)
  })
})
describe('shared settings', () => {
  const go = (p, layers, defaults = {}) => { const e = T.check(schema('set_layers'), { layers, defaults }); if (e) throw new Error(e); return changeLayers(p, layers, undefined, defaults) }
  it('reach every entry that can have them', () => {
    const o = go(emptyProject(), [{ text: 'A' }, { text: 'B', size: 50 }, { shape: 'rect', w: 10 }], { type: 'shape', size: 90, fill: '#ff0000', start: 1, h: 30 }), [a, b, c] = o.project.layers
    expect([a.size, b.size, c.h, c.type, a.type]).toEqual([90, 50, 30, 'shape', 'text'])
    expect(o.project.layers.every((l) => l.start === 1 && l.fill.color === '#ff0000')).toBe(true)
    const q = go(o.project, [{ ids: o.ids, fill: '#00ff00' }], { type: 'text', opacity: 0.5 }).project.layers
    expect(q.map((l) => [l.fill.color, l.props.opacity])).toEqual(Array(3).fill(['#00ff00', 0.5]))
    expect(() => go(emptyProject(), [{ text: 'A', w: 5 }])).toThrow('has no "w"')
  })
})
describe('arranging', () => {
  const sizes = [[100, 50], [300, 80], [200, 20], [60, 60], [90, 10]]
  const base = (o = {}) => set(emptyProject({ duration: 10 }), ...sizes.map(([w, h], i) => ({ type: 'shape', shape: 'rect', name: `R${i}`, w, h, x: i * 7, start: 1, end: 6, ...o })))
  const go = (o, a) => { const e = T.check(schema('arrange_layers'), { ids: o.ids, ...a }); if (e) throw new Error(e); let n = 0; return arrangeLayers(o.project, { ids: o.ids, ...a }, () => `c${n++}`) }, boxes = (r) => r.ids.map((id) => restBounds(r.project.layers.find((l) => l.id === id)))
  it('makes rows, columns and grids from real sizes', () => {
    const row = boxes(go(base(), { layout: 'row', gap: 30, align: 'end', x: 0, y: 100 }))
    for (let i = 1; i < 5; i++) { expect(row[i].x0 - row[i - 1].x1).toBeCloseTo(30, 0); expect(row[i].y1).toBeCloseTo(row[0].y1, 0) }
    expect(row[0].x0 + row[4].x1).toBeCloseTo(0, 0)
    const col = boxes(go(base(), { layout: 'column', gap: 10, align: 'start' }))
    for (let i = 1; i < 5; i++) { expect(col[i].y0 - col[i - 1].y1).toBeCloseTo(10, 0); expect(col[i].x0).toBeCloseTo(col[0].x0, 0) }
    const grid = boxes(go(base(), { layout: 'grid', columns: 2 }))
    for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) expect(Math.min(grid[i].x1, grid[j].x1) - Math.max(grid[i].x0, grid[j].x0) > 0 && Math.min(grid[i].y1, grid[j].y1) - Math.max(grid[i].y0, grid[j].y0) > 0).toBe(false)
  })
  it('fits a group and takes keyframes along', () => {
    const o = base({ keyframes: { y: [{ t: 0, v: 300 }, { t: 1, v: 0 }] } }), r = go(o, { layout: 'row', gap: 500, x: 50, y: 0, fitWidth: 0.9, fitHeight: 0.9 }), b = boxes(r)
    expect(b[4].x1 - b[0].x0).toBeCloseTo(1920 * 0.9, -1); expect((b[4].x1 + b[0].x0) / 2).toBeCloseTo(50, 0)
    const k = r.project.layers[0].tracks.y; expect(k[0].v - k[1].v).toBeCloseTo(300 * r.project.layers[0].props.scale, 0)
  })
  it('times them, on beats too, and copies scenes', () => {
    const times = (r) => r.ids.map((id) => r.project.layers.find((l) => l.id === id)).map((l) => [l.start, l.end])
    expect(times(go(base(), { start: 2, stagger: 0.1 })).slice(0, 2)).toEqual([[2, 6], [2.1, 6]])
    expect(times(go(base(), { stagger: 1, ends: 'move' }))[4]).toEqual([5, 10])
    expect(() => go(base(), { stagger: 3 })).toThrow('ends at')
    expect(() => go(base(), { beats: 1 })).toThrow('no beat')
    const o = base(); o.project = changeProject(o.project, { beat: { parts: [{ bpm: 60 }] } }).project
    expect(times(go(o, { start: 1, beats: 1 })).map((t) => t[0])).toEqual([1, 2, 3, 4, 5])
    const c = go(base(), { copy: true, shift: 6 })
    expect(c.project.layers).toHaveLength(10); expect(c.project.duration).toBe(12); expect(new Set(c.project.layers.map((l) => l.id)).size).toBe(10)
    expect(times(c)[0]).toEqual([7, 12]); expect(c.project.layers[0].start).toBe(1)
  })
  it('moves pieces of several layers as one', () => {
    const card = (i) => [{ type: 'shape', shape: 'rect', w: 400, h: 200 + i * 40, start: 1, end: 8 }, { type: 'shape', shape: 'ellipse', w: 60, h: 60, x: -120, y: 10, start: 1.2, end: 8 }]
    const o = set(emptyProject({ duration: 8 }), ...[0, 1, 2].flatMap(card)), [a, b, c, d, e, f] = o.ids, r = go(o, { ids: [[a, b], [c, d], [e, f]], layout: 'column', gap: 20, align: 'start', stagger: 0.5 }), l = r.project.layers
    for (let i = 0; i < 6; i += 2) { expect([l[i + 1].props.x - l[i].props.x, l[i + 1].props.y - l[i].props.y]).toEqual([-120, 10]); expect([l[i].start, l[i + 1].start]).toEqual([1 + i / 4, 1.2 + i / 4]) }
    expect(restBounds(l[2]).y0 - restBounds(l[0]).y1).toBeCloseTo(20, 0)
    expect(() => go(o, { ids: [[a, b], a] })).toThrow('twice')
  })
  it('keeps the window of a copied mask', () => {
    const o = set(emptyProject({ duration: 9 }), { type: 'shape', shape: 'rect', name: 'W', w: 9, h: 9 }, { type: 'shape', shape: 'rect', name: 'In', w: 9, h: 9, mask: { layer: 'W' } }), r = go(o, { copy: true })
    const [, , w, i] = r.project.layers; expect(i.mask.row).toBe(w.row); expect(w.row).not.toBe(o.project.layers[0].row)
  })
})
describe('advice on design', () => {
  const light = (c) => { const f = (i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5) }, contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  it('has palettes that can be read', () => { for (const c of PALETTES) { expect(contrast(c.text, c.background), c.name).toBeGreaterThan(7); for (const a of c.accents) expect(contrast(a, c.background), `${c.name} ${a}`).toBeGreaterThan(3) } })
  it('sees what looks unfinished, and is quiet otherwise', () => {
    const rect = (o) => ({ type: 'shape', shape: 'rect', w: 50, h: 50, ...o }), say = (...l) => taste(set(emptyProject({ duration: 8 }), ...l).project).join('\n')
    expect(say(...[0, 1, 2, 3].map(() => rect({ in: 'pop' })))).toMatch(/enter together at 0 s/)
    expect(say(rect({ keyframes: { x: [{ t: 0, v: 0, ease: 'linear' }, { t: 1, v: 100 }] } }))).toMatch(/constant speed/)
    expect(say(rect({ end: 4, loop: 'float' }), rect({ loop: 'float' }))).toMatch(/vanishes abruptly at 4 s/)
    expect(say(rect({ in: 'pop' }))).toMatch(/Nothing moves from 0.5 to 8 s/)
    expect(say(rect({ in: 'pop', out: 'fade', loop: 'float' }), rect({ start: 0.1, in: 'pop', loop: 'float' }))).toBe('')
  })
})
