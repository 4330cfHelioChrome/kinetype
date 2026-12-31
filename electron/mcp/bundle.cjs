// The bridge as one file (.mcpb) that Claude Desktop installs. The program writes it on request; the release workflow runs
// `node electron/mcp/bundle.cjs <file>`. The same input always gives the same bytes.
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const { TOOLS } = require('./tools.cjs')

const PARTS = ['bridge.cjs', 'run.cjs', 'protocol.cjs', 'tools.cjs'], HOME = 'https://github.com/4330cfHelioChrome/kinetype'
const first = (s) => /^.*?[.!?](?=\s|$)/s.exec(s)?.[0] ?? s
const manifest = (version) => ({
  manifest_version: '0.2', name: 'kinetype', display_name: 'Kinetype', version,
  description: 'Make typography and motion graphics in the open Kinetype window.',
  long_description: 'Connects Claude with the desktop edition of Kinetype on this computer. Claude writes and animates text, moves the camera, looks at the result and exports the video. You see every change at once, and Ctrl+Z takes it back.\n\nNeeds Kinetype for the desktop, open, with File > Connect an AI switched on.',
  author: { name: '4330cfHelioChrome', url: 'https://github.com/4330cfHelioChrome' },
  repository: { type: 'git', url: HOME }, homepage: 'https://4330cfheliochrome.github.io/kinetype/', documentation: 'https://4330cfheliochrome.github.io/kinetype/guide.html#ai', support: `${HOME}/issues`,
  icon: 'icon.png', license: 'MIT', keywords: ['typography', 'motion graphics', 'animation', 'video'],
  server: { type: 'node', entry_point: 'server/bridge.cjs', mcp_config: { command: 'node', args: ['${__dirname}/server/bridge.cjs', '--find'], env: {} } },
  tools: TOOLS.map((t) => ({ name: t.name, description: first(t.description) })),
  // The open program tells its own tools, so an older file also gets new ones. See bridge.cjs.
  tools_generated: true,
  compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
})

/** `files` is a list of [name, content]. */
function zip(files) {
  const parts = [], index = []
  let at = 0
  for (const [name, data] of files) {
    const n = Buffer.from(name), packed = zlib.deflateRawSync(data, { level: 9 })
    // Needs version 2.0, names in UTF-8, deflate, 1 January 1980.
    const info = Buffer.alloc(26)
    info.writeUInt16LE(20, 0); info.writeUInt16LE(0x800, 2); info.writeUInt16LE(8, 4); info.writeUInt16LE(0, 6); info.writeUInt16LE(33, 8)
    info.writeUInt32LE(zlib.crc32(data), 10); info.writeUInt32LE(packed.length, 14); info.writeUInt32LE(data.length, 18); info.writeUInt16LE(n.length, 22)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), info, n, packed)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), info, tail, n)
    at += 30 + n.length + packed.length
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, list, end])
}
const bundle = (version) => zip([['manifest.json', Buffer.from(JSON.stringify(manifest(version), null, 2))], ['icon.png', fs.readFileSync(path.join(__dirname, 'icon.png'))], ...PARTS.map((f) => [`server/${f}`, fs.readFileSync(path.join(__dirname, f))])])
module.exports = { bundle, PARTS }

if (require.main === module) {
  const to = process.argv[2] ?? 'kinetype.mcpb'
  fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true })
  fs.writeFileSync(to, bundle(require('../../package.json').version))
  console.log(to)
}
