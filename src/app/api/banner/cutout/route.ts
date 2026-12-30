// Removes a photo's background with a public Hugging Face Space, for the
// banner maker. The token stays on the server, and a passcode stops strangers
// using up its daily GPU allowance.

import { createHash, timingSafeEqual } from 'crypto'
import { Client } from '@gradio/client'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const SPACE = process.env.BANNER_SPACE || 'not-lain/background-removal'
const MAX_BYTES = 4 * 1024 * 1024
const TIMEOUT_MS = 50_000

const digest = (value: string) => createHash('sha256').update(value).digest()
const fail = (reason: string, status: number) => Response.json({ reason }, { status })

async function removeBackground(photo: Blob, token: string, signal: AbortSignal) {
  const app = await Client.connect(SPACE, { token: token as `hf_${string}` })
  try {
    if (signal.aborted) throw new Error('Timed out')
    const result = await app.predict('/png', [photo])
    const file = (result.data as { url?: string }[])[0]
    if (!file?.url) throw new Error('The Space returned no file')
    const response = await fetch(file.url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal,
    })
    if (!response.ok) throw new Error(`The result could not be downloaded (${response.status})`)
    return await response.arrayBuffer()
  } finally {
    app.close()
  }
}

export async function POST(request: Request) {
  const token = process.env.HF_TOKEN?.trim()
  const passcode = process.env.BANNER_PASSCODE?.trim()
  if (!token || !passcode) {
    console.error('Banner cut-out: HF_TOKEN or BANNER_PASSCODE is not set')
    return fail('setup', 503)
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return fail('photo', 400)
  }
  const given = String(form.get('passcode') ?? '').trim()
  if (!timingSafeEqual(digest(given), digest(passcode))) {
    // Slows down guessing
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return fail('passcode', 401)
  }
  const photo = form.get('photo')
  if (!(photo instanceof Blob) || photo.type !== 'image/jpeg' || photo.size > MAX_BYTES) {
    return fail('photo', 400)
  }

  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const png = await Promise.race([
      removeBackground(photo, token, abort.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.abort()
          reject(new Error('Timed out'))
        }, TIMEOUT_MS)
      }),
    ])
    return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } })
  } catch (cause) {
    const message = String((cause as { message?: unknown })?.message ?? cause)
    console.error('Banner cut-out failed:', message)
    return /quota/i.test(message) ? fail('quota', 429) : fail('unavailable', 502)
  } finally {
    clearTimeout(timer)
  }
}
