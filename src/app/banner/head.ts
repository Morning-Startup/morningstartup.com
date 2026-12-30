// Works out where the head is in a photo, so every speaker is drawn at the
// same size. Runs in the browser.

import { context, makeCanvas } from './cutout'

const FACE_PATH = '/banner/face/'

type FaceApi = typeof import('@vladmandic/face-api')

/** All in pixels of the photo. */
export type Head = {
  /** Middle of the head */
  x: number
  chin: number
  /** Top of the hair to the chin */
  size: number
  /** The edges of the person, not of the photo */
  left: number
  right: number
  bottom: number
}

let ready: Promise<FaceApi> | null = null

function load() {
  if (!ready) {
    ready = (async () => {
      const url = `${FACE_PATH}face-api.esm.js`
      const api: FaceApi = await import(/* webpackIgnore: true */ url)
      await Promise.all([
        api.nets.tinyFaceDetector.loadFromUri(FACE_PATH),
        api.nets.faceLandmark68TinyNet.loadFromUri(FACE_PATH),
      ])
      return api
    })()
    ready.catch(() => {
      ready = null
    })
  }
  return ready
}

const SIDE = 640

/** Height of the brows, eyes and chin, in pixels of the photo. */
async function findFace(photo: HTMLCanvasElement) {
  const api = await load()
  // A margin helps when the face fills the photo
  const scale = SIDE / Math.max(photo.width, photo.height)
  const margin = SIDE * 0.15
  const small = makeCanvas(photo.width * scale + margin * 2, photo.height * scale + margin * 2)
  const ctx = context(small)
  ctx.fillStyle = '#999'
  ctx.fillRect(0, 0, small.width, small.height)
  ctx.drawImage(photo, margin, margin, photo.width * scale, photo.height * scale)
  for (const inputSize of [416, 224, 608, 160]) {
    const options = new api.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.3 })
    const found = await api.detectSingleFace(small, options).withFaceLandmarks(true)
    if (!found) continue
    const p = found.landmarks.positions
    const y = (...points: number[]) =>
      (points.reduce((sum, i) => sum + p[i].y, 0) / points.length - margin) / scale
    return { brow: y(19, 24), eyes: y(36, 39, 42, 45), chin: y(8) }
  }
  return null
}

/** `cutout` is the photo with its background removed, at the same size. */
export async function findHead(photo: HTMLCanvasElement, cutout: HTMLCanvasElement): Promise<Head> {
  const face = await findFace(photo).catch((cause) => {
    console.error(cause)
    return null
  })

  // The outline of the person, row by row
  const scale = Math.min(1, 240 / Math.max(cutout.width, cutout.height))
  const small = makeCanvas(cutout.width * scale, cutout.height * scale)
  const { width, height } = small
  const ctx = context(small)
  ctx.drawImage(cutout, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  const rows = Array.from({ length: height }, (_, y) => {
    let count = 0
    let sum = 0
    let left = width
    let right = 0
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= 128) continue
      count++
      sum += x + 0.5
      left = Math.min(left, x)
      right = x + 1
    }
    return { count, sum, left, right }
  })
  const first = rows.findIndex((r) => r.count > 1)
  if (first < 0) {
    return {
      x: photo.width / 2,
      chin: photo.height * 0.55,
      size: photo.height * 0.45,
      left: 0,
      right: photo.width,
      bottom: photo.height,
    }
  }
  let last = height
  while (last > first + 1 && rows[last - 1].count <= 1) last--

  const top = first / scale
  let size: number
  if (face && face.chin > face.brow) {
    // Hair to chin, measured twice because the chin is sometimes a little off
    const drop = face.chin - face.brow
    const measured = (face.chin - top + (face.eyes - top) / 0.51) / 2
    size = Math.min(drop * 2.2, Math.max(drop * 1.5, measured))
  } else {
    // No face found. The head ends about where the outline widens to shoulders.
    let y = first + 1
    const widths: number[] = []
    for (; y < last; y++) {
      widths.push(rows[y].count)
      const middle = [...widths].sort((a, b) => a - b)[widths.length >> 1]
      if (y - first >= 1.3 * middle) break
    }
    size = (y - first) / scale / 0.88
  }
  const chin = face ? Math.max(top + size, face.chin - size * 0.1) : top + size

  // Centre on the upper part of the head, before long hair spreads out
  const from = Math.max(first, Math.round((chin - size) * scale))
  const band = rows.slice(from, Math.max(from + 1, Math.round((chin - size * 0.35) * scale)))
  const count = band.reduce((n, r) => n + r.count, 0)
  const sum = band.reduce((n, r) => n + r.sum, 0)

  const body = rows.slice(Math.max(first, Math.round(last - (last - first) * 0.12)), last)
  return {
    x: count ? sum / count / scale : photo.width / 2,
    chin,
    size: Math.max(size, 1),
    left: Math.min(...body.map((r) => r.left)) / scale,
    right: Math.max(...body.map((r) => r.right)) / scale,
    bottom: last / scale,
  }
}
