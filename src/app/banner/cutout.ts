// Background removal. A Hugging Face model does it, through our own server.
// If that isn't available, a smaller model in the browser does a rougher job.

const ORT_PATH = '/banner/ort/'
const MODEL_PATH = '/banner/model/modnet.onnx'
const MODEL_SIDE = 512
// What the Hugging Face model works at, so sending more adds nothing
const UPLOAD_SIDE = 1024
const UPLOAD_WAIT_MS = 58_000

const SECOND_BEST = 'This is a rougher cut-out, made without Hugging Face.'
const NOTES: Record<string, string> = {
  none: `${SECOND_BEST} Enter the passcode, then try again for a cleaner one.`,
  passcode: `That passcode isn't right. ${SECOND_BEST} Check the passcode, then try again.`,
  quota: `Today's free Hugging Face time has run out. ${SECOND_BEST} Try again tomorrow for a cleaner one.`,
  setup: `Hugging Face isn't set up on this site yet. ${SECOND_BEST}`,
  unavailable: `Hugging Face didn't answer. ${SECOND_BEST} Try again in a minute for a cleaner one.`,
}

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

export function context(canvas: HTMLCanvasElement) {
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

/** Asks the server for a cut-out and returns its outline, or why it couldn't. */
async function findPersonOnline(photo: HTMLCanvasElement, passcode: string) {
  const scale = Math.min(1, UPLOAD_SIDE / Math.max(photo.width, photo.height))
  const small = makeCanvas(photo.width * scale, photo.height * scale)
  const smallCtx = context(small)
  smallCtx.imageSmoothingQuality = 'high'
  // JPEG has no transparency, so see-through areas would turn black
  smallCtx.fillStyle = '#fff'
  smallCtx.fillRect(0, 0, small.width, small.height)
  smallCtx.drawImage(photo, 0, 0, small.width, small.height)
  const jpeg = await new Promise<Blob | null>((resolve) => small.toBlob(resolve, 'image/jpeg', 0.92))
  if (!jpeg) return 'unavailable'

  const form = new FormData()
  form.set('passcode', passcode)
  form.set('photo', jpeg, 'photo.jpg')
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), UPLOAD_WAIT_MS)
  try {
    const response = await fetch('/api/banner/cutout', { method: 'POST', body: form, signal: abort.signal })
    if (!response.ok) {
      const { reason } = await response.json().catch(() => ({ reason: '' }))
      return typeof reason === 'string' && reason in NOTES ? reason : 'unavailable'
    }
    const cutout = await createImageBitmap(await response.blob())
    const mask = makeCanvas(small.width, small.height)
    const ctx = context(mask)
    ctx.drawImage(cutout, 0, 0, mask.width, mask.height)
    cutout.close()
    const image = ctx.getImageData(0, 0, mask.width, mask.height)
    for (let i = 0; i < image.data.length; i += 4) {
      const v = image.data[i + 3]
      image.data.set([v, v, v, 255], i)
    }
    ctx.putImageData(image, 0, 0)
    return mask
  } catch (cause) {
    console.error(cause)
    return 'unavailable'
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Returns a greyscale canvas, white where the person is, and a note for the
 * person using the page when it is the rougher version.
 */
export async function findPerson(photo: HTMLCanvasElement, passcode: string) {
  const online = passcode.trim() ? await findPersonOnline(photo, passcode) : 'none'
  if (typeof online !== 'string') return { mask: online, note: '' }
  return { mask: await findPersonHere(photo), note: NOTES[online] }
}

// The model can only work on one photo at a time
let queue: Promise<unknown> = Promise.resolve()

function findPersonHere(photo: HTMLCanvasElement) {
  const next = queue.then(() => runModel(photo))
  queue = next.catch(() => {})
  return next
}

async function runModel(photo: HTMLCanvasElement) {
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

const greys = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

/** A black and white copy, with the contrast evened out so mixed photos match. */
export function toGrey(photo: HTMLCanvasElement) {
  const known = greys.get(photo)
  if (known) return known
  const { width, height } = photo
  const out = makeCanvas(width, height)
  const ctx = context(out)
  ctx.drawImage(photo, 0, 0)
  const image = ctx.getImageData(0, 0, width, height)
  const { data } = image
  const counts = new Array<number>(256).fill(0)
  let total = 0
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    data[i] = v
    if (data[i + 3] > 200) {
      counts[v]++
      total++
    }
  }
  const level = (share: number) => {
    let seen = 0
    for (let v = 0; v < 256; v++) {
      seen += counts[v]
      if (seen >= total * share) return v
    }
    return 255
  }
  const low = level(0.01) * 0.6
  const range = Math.max(60, level(0.985) - low)
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((data[i] - low) * 255) / range))
    data[i] = data[i + 1] = data[i + 2] = v
  }
  ctx.putImageData(image, 0, 0)
  greys.set(photo, out)
  return out
}
