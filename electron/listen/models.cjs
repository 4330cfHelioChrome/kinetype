const fs = require('node:fs')
const path = require('node:path')

// What Kinetype needs to understand singing. The files are fetched once, after the user agreed, from the releases of sherpa-onnx.
const FROM = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'
const MODELS = {
  // Separates the voice from the instruments.
  vocals: { url: `${FROM}/source-separation-models/UVR_MDXNET_9482.onnx`, size: 29704738, sha: '9d78f8566fa8198065214ab628be1de966a500c57786695aa4b13e2b27a7727d', files: ['vocals.onnx'] },
  // Hears syllables and when they are sung: Korean, English, Japanese, Chinese, Cantonese.
  voice: { url: `${FROM}/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2`, size: 163002883, sha: '7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e', files: ['model.int8.onnx', 'tokens.txt'] },
  // Hears words better, in 99 languages, but not when.
  words: { url: `${FROM}/asr-models/sherpa-onnx-whisper-turbo.tar.bz2`, size: 563790207, sha: 'b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22', files: ['turbo-encoder.int8.onnx', 'turbo-decoder.int8.onnx', 'turbo-tokens.txt'] },
}
const BASE = ['vocals', 'voice']
const have = (dir, id) => MODELS[id].files.every((f) => fs.existsSync(path.join(dir, id, f)))
const missing = (dir, better) => [...BASE, ...(better ? ['words'] : [])].filter((id) => !have(dir, id))
const megabytes = (ids) => Math.round(ids.reduce((s, id) => s + MODELS[id].size, 0) / 1e6)
module.exports = { MODELS, BASE, have, missing, megabytes }
