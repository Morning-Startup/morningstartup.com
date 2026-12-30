// Copies the files the banner maker loads at runtime from node_modules into
// public/, so they are served from our own domain. Runs before dev and build.
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')

function copy(from, to, files) {
  const target = path.join(root, 'public', 'banner', to)
  fs.mkdirSync(target, { recursive: true })
  for (const file of files) {
    fs.copyFileSync(path.join(root, 'node_modules', from, file), path.join(target, path.basename(file)))
  }
}

copy('onnxruntime-web/dist', 'ort', [
  'ort.wasm.min.mjs',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
])
copy('@vladmandic/face-api', 'face', [
  'dist/face-api.esm.js',
  'model/tiny_face_detector_model-weights_manifest.json',
  'model/tiny_face_detector_model.bin',
  'model/face_landmark_68_tiny_model-weights_manifest.json',
  'model/face_landmark_68_tiny_model.bin',
])
