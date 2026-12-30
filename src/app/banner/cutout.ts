// Background removal. Runs entirely in the browser: photos are never uploaded.

const ORT_PATH = '/banner/ort/'
const MODEL_PATH = '/banner/model/modnet.onnx'
const MODEL_SIDE = 512

type Ort = typeof import('onnxruntime-web')
type Session = import('onnxruntime-web').InferenceSession

let ready: Promise<{ ort: Ort; session: Session }> | null = null

function load() {
  if (!ready) {
    ready = (async () => {
      const url = `${ORT_PATH}ort.wasm.min.mjs`
      const ort: Ort = await import(/* webpackIgnore: true */ url)
      ort.env.wasm.wasmPaths = ORT_PATH
      ort.env.wasm.numThreads = 1
      const session = await ort.InferenceSession.create(MODEL_PATH, {
        executionProviders: ['wasm'],
      })
      return { ort, session }
    })()
    // Let the next attempt start again after a failed download
    ready.catch(() => {
      ready = null
    })
  }
  return ready
}

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser cannot draw the banner.')
  return ctx
}

/** True when the photo already has a see-through background. */
export function hasTransparency(photo: HTMLCanvasElement) {
  const small = makeCanvas(100, 100)
  const ctx = context(small)
  ctx.drawImage(photo, 0, 0, 100, 100)
  const { data } = ctx.getImageData(0, 0, 100, 100)
  let clear = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear++
  return clear > 200
}

/** Returns a greyscale canvas, white where the person is. */
export async function findPerson(photo: HTMLCanvasElement) {
  const { ort, session } = await load()

  // Shortest side 512, both sides a multiple of 32, as the model expects
  const scale = MODEL_SIDE / Math.min(photo.width, photo.height)
  const side = (n: number) => Math.min(1536, Math.max(32, Math.round((n * scale) / 32) * 32))
  const w = side(photo.width)
  const h = side(photo.height)

  const input = makeCanvas(w, h)
  const ctx = context(input)
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(photo, 0, 0, w, h)
  const rgba = ctx.getImageData(0, 0, w, h).data

  const pixels = new Float32Array(3 * w * h)
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      pixels[c * w * h + i] = rgba[i * 4 + c] / 127.5 - 1
    }
  }

  const result = await session.run({
    [session.inputNames[0]]: new ort.Tensor('float32', pixels, [1, 3, h, w]),
  })
  const matte = result[session.outputNames[0]].data as Float32Array

  const mask = makeCanvas(w, h)
  const image = new ImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(Math.min(1, Math.max(0, matte[i])) * 255)
    image.data.set([v, v, v, 255], i * 4)
  }
  context(mask).putImageData(image, 0, 0)
  return mask
}

/** Cuts the person out. A higher trim (0 to 1) shaves more off the edge. */
export function applyMask(photo: HTMLCanvasElement, mask: HTMLCanvasElement, trim: number) {
  const { width, height } = photo
  const scaled = makeCanvas(width, height)
  const maskCtx = context(scaled)
  maskCtx.imageSmoothingQuality = 'high'
  maskCtx.drawImage(mask, 0, 0, width, height)
  const alpha = maskCtx.getImageData(0, 0, width, height).data

  const out = makeCanvas(width, height)
  const ctx = context(out)
  ctx.drawImage(photo, 0, 0)
  const image = ctx.getImageData(0, 0, width, height)
  const low = trim * 0.8
  const high = Math.max(low + 0.1, 0.9)
  for (let i = 0; i < alpha.length; i += 4) {
    const a = Math.min(1, Math.max(0, (alpha[i] / 255 - low) / (high - low)))
    image.data[i + 3] = Math.round(a * image.data[i + 3])
  }
  ctx.putImageData(image, 0, 0)
  return out
}

export type Bounds = { top: number; bottom: number; headX: number }

/** Finds the subject, in fractions of the photo's size. */
export function findBounds(cutout: HTMLCanvasElement): Bounds {
  const S = 160
  const small = makeCanvas(S, S)
  const ctx = context(small)
  ctx.drawImage(cutout, 0, 0, S, S)
  const { data } = ctx.getImageData(0, 0, S, S)

  const rows: { count: number; sum: number }[] = []
  for (let y = 0; y < S; y++) {
    let count = 0
    let sum = 0
    for (let x = 0; x < S; x++) {
      if (data[(y * S + x) * 4 + 3] > 128) {
        count++
        sum += x + 0.5
      }
    }
    rows.push({ count, sum })
  }

  const top = rows.findIndex((r) => r.count > 1)
  if (top < 0) return { top: 0, bottom: 1, headX: 0.5 }
  let bottom = S
  while (bottom > top + 1 && rows[bottom - 1].count <= 1) bottom--

  // The head is roughly the top third of the subject
  const head = rows.slice(top, top + Math.max(1, Math.round((bottom - top) * 0.35)))
  const count = head.reduce((n, r) => n + r.count, 0)
  const sum = head.reduce((n, r) => n + r.sum, 0)
  return { top: top / S, bottom: bottom / S, headX: count ? sum / count / S : 0.5 }
}
