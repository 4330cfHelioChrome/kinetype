// For programs that start their tools themselves and talk over stdin and stdout, such as Claude Desktop. Kinetype copies this folder next
// to its settings whenever it starts. In the file for Claude Desktop (bundle.cjs) it is somewhere else and is told with --find to look
// for that copy. This file only starts the newest version of the bridge, so that an extension never has to be installed again.
const os = require('node:os')
const path = require('node:path')

function places() {
  if (!process.argv.includes('--find')) return [path.join(__dirname, '..')]
  const home = (...p) => path.join(os.homedir(), ...p), { APPDATA, XDG_CONFIG_HOME } = process.env
  const dirs = process.platform === 'win32' ? [APPDATA, home('AppData', 'Roaming')] : process.platform === 'darwin' ? [home('Library', 'Application Support')] : [XDG_CONFIG_HOME, home('.config')]
  return dirs.filter(Boolean).map((d) => path.join(d, 'Kinetype'))
}
const homes = places()
let run = null
for (const d of homes) if (!run) try { run = require(path.join(d, 'mcp', 'run.cjs')).run } catch { /* not installed yet, or older than this file */ }
;(run ?? require('./run.cjs').run)(homes)
