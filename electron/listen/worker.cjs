// Runs in a process of its own, as plain Node.js: unpacks the models, and finds out what is sung when. One task for each process.
// (In a utility process of Electron the native part of sherpa-onnx crashes.)
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { phrases, inPieces, untar } = require('./audio.cjs')
const { MODELS, have } = require('./models.cjs')

/** Checks a downloaded file and puts what is needed of it into a folder, which gets its name only when everything is there. */
async function unpack(dir, id, file, progress) {
  const m = MODELS[id], part = path.join(dir, `${id}.part`), to = path.join(dir, id)
  fs.rmSync(part, { recursive: true, force: true })
  fs.mkdirSync(part, { recursive: true })
  try {
    const hash = crypto.createHash('sha256')
    for await (const d of fs.createReadStream(file, { highWaterMark: 1 << 20 })) hash.update(d)
    if (hash.digest('hex') !== m.sha) throw new Error('The download is damaged or was changed. Try again later.')
    if (m.url.endsWith('.bz2')) {
      const create = (name) => { const f = fs.openSync(path.join(part, name), 'w'); return { write: (d) => { fs.writeSync(f, d) }, end: () => fs.closeSync(f) } }
      const take = untar((name) => m.files.includes(name) ? create(name) : null), source = fs.createReadStream(file, { highWaterMark: 1 << 20 })
      let got = 0
      source.on('data', (d) => progress('unpack', (got += d.length) / m.size))
      await new Promise((ok, no) => {
        const out = source.pipe(require('unbzip2-stream')())
        let turn = Promise.resolve()
        source.on('error', no); out.on('error', no)
        // An old kind of stream: it waits while a piece is written.
        out.on('data', (d) => { out.pause(); turn = turn.then(() => take(Buffer.from(d))).then(() => out.resume(), no) })
        out.on('end', () => turn.then(ok, no))
      })
    } else fs.copyFileSync(file, path.join(part, m.files[0]))
    fs.rmSync(to, { recursive: true, force: true })
    fs.renameSync(part, to)
    if (!have(dir, id)) throw new Error('The download is incomplete.')
  } finally { fs.rmSync(part, { recursive: true, force: true }) }
}

const TAG = /<\|[^|]*\|>/g
const threads = () => Math.max(1, Math.min(6, os.availableParallelism() - 1))
/** Returns the voice without the instruments, as one channel. */
async function voiceOf({ dir, channels, rate }, progress) {
  const sherpa = require('sherpa-onnx-node'), split = new sherpa.OfflineSourceSeparation({ model: { uvr: { model: path.join(dir, 'vocals', 'vocals.onnx') }, numThreads: threads() } })
  // Short pieces: long ones need much memory, and more than 2 GB at once ends the process.
  return inPieces(channels, rate, (samples) => {
    const r = split.process({ samples, sampleRate: rate, enableExternalBuffer: false }), stem = r.stems[0].samples ?? r.stems[0]
    // Back to the clock of the music, if the model has another one.
    if (r.sampleRate === rate) return stem
    const k = r.sampleRate / rate, n = samples[0].length
    return stem.map((c) => Float32Array.from({ length: n }, (_, i) => { const x = i * k, a = Math.floor(x); return (c[a] ?? 0) + ((c[a + 1] ?? 0) - (c[a] ?? 0)) * (x - a) }))
  }, (d) => progress('voice', d), 8, 0.5)
}
/** Returns [{ start, end, language, text, better, tokens: [[text, time]] }] for a voice. */
async function wordsOf({ dir, voice, rate, language, better }, progress) {
  const sherpa = require('sherpa-onnx-node'), numThreads = threads(), at = (...p) => path.join(dir, ...p)
  const parts = phrases(voice, rate), text = (r, samples) => { const s = r.createStream(); s.acceptWaveform({ samples, sampleRate: rate }); r.decode(s); return r.getResult(s) }
  const piece = ([a, b]) => { const from = Math.max(0, Math.round((a - 0.2) * rate)); return [voice.slice(from, Math.round((b + 0.2) * rate)), from / rate] }
  const known = ['zh', 'en', 'ja', 'ko', 'yue'].includes(language)
  const ear = new sherpa.OfflineRecognizer({ modelConfig: { senseVoice: { model: at('voice', 'model.int8.onnx'), language: known ? language : 'auto', useInverseTextNormalization: 0 }, tokens: at('voice', 'tokens.txt'), numThreads } })
  const heard = []
  for (const [i, p] of parts.entries()) {
    const [samples, from] = piece(p), r = text(ear, samples), said = r.text.replace(TAG, '').trim()
    if (/[\p{L}\p{N}]/u.test(said)) heard.push({ start: p[0], end: p[1], language: r.lang.replace(/[<|>]/g, ''), text: said, better: null, tokens: r.tokens.map((t, k) => [t.replace(/▁/g, ' '), from + (r.timestamps[k] ?? 0)]) })
    progress('listen', (i + 1) / parts.length / (better ? 6 : 1))
  }
  if (better && heard.length) {
    const reader = new sherpa.OfflineRecognizer({ modelConfig: { whisper: { encoder: at('words', 'turbo-encoder.int8.onnx'), decoder: at('words', 'turbo-decoder.int8.onnx'), language: language === 'auto' ? '' : language, task: 'transcribe', tailPaddings: -1 }, tokens: at('words', 'turbo-tokens.txt'), numThreads } })
    for (const [i, h] of heard.entries()) {
      const r = text(reader, piece([h.start, h.end])[0])
      h.better = r.text.trim() || null
      if (language === 'auto' && r.lang) h.language = r.lang.replace(/[<|>]/g, '')
      progress('listen', (1 + (5 * (i + 1)) / heard.length) / 6)
    }
  }
  return heard
}
module.exports = { unpack, voiceOf, wordsOf }

if (process.send && require.main === module) {
  process.once('message', async (m) => {
    let last = 0
    const progress = (step, done) => { const now = Date.now(); if (now - last > 100 || done === 1) { last = now; process.send({ step, done }) } }
    let answer
    try { answer = { result: m.file ? (await unpack(m.dir, m.id, m.file, progress), null) : m.voice ? await wordsOf(m, progress) : await voiceOf(m, progress) } } catch (e) { answer = { error: e.message || String(e) } }
    process.send(answer, () => process.exit(0))
  })
  // Kinetype was closed.
  process.once('disconnect', () => process.exit(0))
}
