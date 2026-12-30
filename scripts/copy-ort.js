// Copies the onnxruntime-web files the banner maker loads at runtime into
// public/, so they are served from our own domain. Runs before dev and build.
const fs = require('fs')
const path = require('path')

const from = path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist')
const to = path.join(__dirname, '..', 'public', 'banner', 'ort')

fs.mkdirSync(to, { recursive: true })
for (const file of [
  'ort.wasm.min.mjs',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
]) {
  fs.copyFileSync(path.join(from, file), path.join(to, file))
}
