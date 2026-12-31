const { app, dialog, net } = require('electron')
const { fork } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { BASE, MODELS, have, missing, megabytes } = require('./listen/models.cjs')

// Finds the words in music. All of it happens on this computer; only the models are fetched, once, after a question.
const DIR = () => path.join(app.getPath('userData'), 'listening')
let child = null, state = null, abort = null
const status = () => ({ busy: state, base: missing(DIR(), false).length === 0, better: have(DIR(), 'words'), sizes: { base: megabytes(BASE), better: megabytes(['words']) } })

function work(message) {
  return new Promise((ok, no) => {
    const c = child = fork(path.join(__dirname, 'listen', 'worker.cjs'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, execArgv: [], serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true })
    let over = false
    const end = (fn, v) => { if (over) return; over = true; child = null; fn(v) }
    c.on('message', (m) => { if (m.error) end(no, new Error(m.error)); else if ('result' in m) end(ok, m.result); else state = { step: m.step, done: m.done } })
    c.on('error', (e) => end(no, e))
    c.on('exit', () => end(no, new Error(c.stopped ? 'Listening was stopped.' : 'Listening ended unexpectedly. The memory may be full: close other programs and try again.')))
    c.send(message, (e) => { if (e) end(no, e) })
  })
}
async function alone(fn) {
  if (state) throw new Error('Kinetype is already busy with this.')
  state = { step: 'ask', done: 0 }
  try { return await fn() } finally { state = null }
}
async function fetchModels(ids) {
  const all = ids.reduce((s, id) => s + MODELS[id].size, 0)
  let got = 0
  await fs.promises.mkdir(DIR(), { recursive: true })
  for (const id of ids) {
    const file = path.join(DIR(), `${id}.download`)
    state = { step: 'download', done: got / all }
    abort = new AbortController()
    try {
      const r = await net.fetch(MODELS[id].url, { signal: abort.signal })
      if (!r.ok || !r.body) throw new Error(`The download was refused (${r.status}). Try again later.`)
      const out = await fs.promises.open(file, 'w')
      try { for await (const d of r.body) { await out.write(d); state = { step: 'download', done: (got += d.length) / all } } } finally { await out.close() }
      abort = null
      state = { step: 'unpack', done: 0 }
      await work({ dir: DIR(), id, file })
    } catch (e) {
      if (abort?.signal.aborted) throw new Error('The download was stopped.')
      throw new Error(e.message.startsWith('net::') ? `The download failed. Check the internet connection. (${e.message})` : e.code === 'ENOSPC' ? 'The disk is full.' : e.message)
    } finally { abort = null; await fs.promises.rm(file, { force: true }).catch(() => {}) }
  }
}

exports.init = (handle, win) => {
  // Nothing may go on working after Kinetype was closed.
  process.on('exit', () => child?.kill('SIGKILL'))
  app.on('quit', () => child?.kill('SIGKILL'))
  handle('listenState', status)
  handle('listenGet', async (better) => { await alone(() => fetchModels(missing(DIR(), better === true))); return status() })
  handle('listenStop', () => { abort?.abort(); if (child) { child.stopped = true; child.kill() } })
  handle('listenRemove', async () => { await alone(() => fs.promises.rm(DIR(), { recursive: true, force: true })); return status() })
  handle('listen', (channels, rate, language) => alone(async () => {
    if (!Array.isArray(channels) || !channels.length || channels.length > 2 || !channels.every((c) => c instanceof Float32Array && c.length === channels[0].length)) throw new Error('This sound cannot be read.')
    if (missing(DIR(), false).length) {
      const base = megabytes(BASE), all = base + megabytes(['words'])
      const { response } = await dialog.showMessageBox(win(), { type: 'question', title: 'Kinetype', message: 'Download what is needed to hear lyrics?', detail: `An AI wants to read the lyrics from your music. Kinetype does this on your computer and sends the music nowhere, but it has to fetch files from github.com once.\n\nStandard (${base} MB): Korean, English, Japanese, Chinese.\nBest (${all} MB): understands words better, and other languages. Takes longer and needs about 4 GB of free memory.`, buttons: [`Best (${all} MB)`, `Standard (${base} MB)`, 'Cancel'], defaultId: 1, cancelId: 2, noLink: true })
      if (response === 2) throw new Error('The user did not want the download. Ask for the lyrics instead, or whether to try again.')
      await fetchModels(missing(DIR(), response === 0))
    }
    state = { step: 'voice', done: 0 }
    // Two processes, so that the first one gives its memory back.
    const voice = await work({ dir: DIR(), channels, rate })
    state = { step: 'listen', done: 0 }
    return work({ dir: DIR(), voice, rate, language: String(language || 'auto'), better: have(DIR(), 'words') })
  }))
}
