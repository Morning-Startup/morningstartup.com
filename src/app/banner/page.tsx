'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  HEIGHT,
  MAX_SPEAKERS,
  WIDTH,
  circleRadius,
  drawBanner,
  isRow,
  loadFonts,
  type Circle,
  type Layout,
  type Photo,
} from './draw'
import { applyMask, findBounds, findPerson, hasTransparency, makeCanvas } from './cutout'

const MAX_PHOTO_SIDE = 2000
const DRAFT_KEY = 'banner-draft-2'
const PASSCODE_KEY = 'banner-passcode'

type Text = Layout & {
  title: string
  subtitle: string
  names: string[]
  roles: string[]
  sharedRole: string
  titleScale: number
}

type Slot = {
  original: HTMLCanvasElement
  mask: HTMLCanvasElement | null
  image: HTMLCanvasElement
  removeBackground: boolean
  /** Set when the cut-out is the rougher version, to say why */
  note: string
  trim: number
  x: number
  y: number
  scale: number
  /** The scale the photo was first placed at, which the size slider works from */
  baseScale: number
}

const each = <T,>(value: T): T[] => Array.from({ length: MAX_SPEAKERS }, () => value)

const EMPTY: Text = {
  count: 1,
  stacked: false,
  title: '',
  subtitle: '',
  names: each(''),
  roles: each(''),
  sharedRole: '',
  titleScale: 1,
}

const fieldClass =
  'block w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 placeholder-gray-400 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500'
const choiceClass =
  'flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-gray-300 px-2 py-3 text-sm font-medium text-gray-700 has-[:checked]:border-purple-600 has-[:checked]:bg-purple-50 has-[:checked]:text-purple-800 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500'
const labelClass = 'mb-2 block text-sm font-medium text-gray-700'

async function readPhoto(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new Error(
        `This browser can't open ${file.name}. Save it as a JPG or PNG and try again.`,
      )
    }
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = makeCanvas(img.naturalWidth * scale, img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot draw the banner.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Where a photo goes before anyone moves it. A radius of 0 means no circle. */
function place(image: HTMLCanvasElement, r: number) {
  if (r) {
    const scale = (r * 2) / Math.min(image.width, image.height)
    // Portrait photos usually have the face near the top
    const spare = Math.max(0, image.height * scale - r * 2)
    return { x: 0, y: spare * 0.3, scale, baseScale: scale }
  }
  const { top, bottom, headX } = findBounds(image)
  const scale = (HEIGHT - 65) / ((bottom - top) * image.height)
  return {
    x: 1545 - (headX - 0.5) * image.width * scale,
    y: HEIGHT + 2 - (bottom - 0.5) * image.height * scale,
    scale,
    baseScale: scale,
  }
}

function fileName(text: Text) {
  // A panel's names would make a very long file name
  const names = text.count > 2 ? [] : text.names.slice(0, text.count).filter((n) => n.trim())
  const base = (names.join(' and ') || text.title)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return `morning-startup-${base || 'banner'}.png`
}

/** Reads saved words, ignoring anything that isn't the shape we expect. */
function readDraft(): Text | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    const full = (list: unknown) => Array.isArray(list) && list.length === MAX_SPEAKERS
    const valid = saved && full(saved.names) && full(saved.roles) && saved.count >= 1 && saved.count <= MAX_SPEAKERS
    return valid ? { ...EMPTY, ...saved } : null
  } catch {
    return null
  }
}

export default function BannerPage() {
  const [text, setText] = useState<Text>(EMPTY)
  const [slots, setSlots] = useState<(Slot | null)[]>(each(null))
  const [busy, setBusy] = useState<string[]>(each(''))
  const [error, setError] = useState('')
  const [passcode, setPasscode] = useState('')
  const [assets, setAssets] = useState<{ logo: HTMLImageElement } | null>(null)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const [over, setOver] = useState(-1)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ index: number; x: number; y: number } | null>(null)
  // Counts loads per slot, so a slow photo can't replace a newer one
  const jobs = useRef(each(0))
  const circles = useRef<Circle[]>([])
  // Lets a photo that took a while to open see the layout as it is now
  const latest = useRef<Text>(text)
  latest.current = text

  const { count } = text
  const single = count === 1
  const row = isRow(text)
  const set = <K extends keyof Text>(key: K, value: Text[K]) =>
    setText((t) => ({ ...t, [key]: value }))
  const setAt = (key: 'names' | 'roles', index: number, value: string) =>
    setText((t) => ({ ...t, [key]: t[key].map((v, i) => (i === index ? value : v)) }))
  const updateSlot = useCallback((index: number, change: (slot: Slot) => Slot) => {
    setSlots((all) => all.map((s, i) => (i === index && s ? change(s) : s)))
  }, [])
  const setBusyAt = (index: number, message: string) =>
    setBusy((all) => all.map((b, i) => (i === index ? message : b)))

  useEffect(() => {
    const logo = new Image()
    logo.src = '/assets/img/logo-original.png'
    Promise.all([logo.decode(), loadFonts()])
      .then(() => setAssets({ logo }))
      .catch(() => setError('The logo or fonts did not load. Check your connection and reload the page.'))
  }, [])

  // Remember the words, but not the photos, on this computer
  useEffect(() => {
    const saved = readDraft()
    if (saved) setText(saved)
    try {
      setPasscode(localStorage.getItem(PASSCODE_KEY) || '')
    } catch {}
    setDraftLoaded(true)
  }, [])
  useEffect(() => {
    if (!draftLoaded) return
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(text))
    } catch {}
  }, [text, draftLoaded])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx || !assets) return
    const photos: (Photo | null)[] = slots
    circles.current = drawBanner(
      ctx,
      {
        ...text,
        title: text.title || 'Your talk title',
        names: text.names.map((n, i) => n || (text.count === 1 ? 'Speaker name' : `Speaker ${i + 1}`)),
        photos,
      },
      assets.logo,
    )
  }, [text, slots, assets])

  function changePasscode(value: string) {
    setPasscode(value)
    try {
      localStorage.setItem(PASSCODE_KEY, value)
    } catch {}
  }

  async function cutOut(index: number, original: HTMLCanvasElement, trim: number) {
    setBusyAt(index, 'Removing the background. This can take up to a minute.')
    // Give the message a chance to show before the work starts
    await new Promise((resolve) => setTimeout(resolve, 50))
    const { mask, note } = await findPerson(original, passcode)
    return { mask, note, image: applyMask(original, mask, trim) }
  }

  async function addPhoto(index: number, file: File | undefined) {
    if (!file) return
    const job = ++jobs.current[index]
    setError('')
    setBusyAt(index, 'Opening the photo.')
    try {
      const original = await readPhoto(file)
      const trim = 0.3
      let mask: HTMLCanvasElement | null = null
      let image = original
      let removeBackground = false
      let note = ''
      if (single && !hasTransparency(original)) {
        try {
          ;({ mask, image, note } = await cutOut(index, original, trim))
          removeBackground = true
        } catch (cause) {
          console.error(cause)
          setError(
            'The background could not be removed, so the photo is shown as it is. Turn on "Remove the background" to try again, or use a photo that is already cut out.',
          )
        }
      }
      if (job !== jobs.current[index]) return
      const r = circleRadius(latest.current)
      if (r) {
        image = original
        removeBackground = false
      }
      const slot: Slot = { original, mask, image, removeBackground, note, trim, ...place(image, r) }
      setSlots((all) => all.map((s, i) => (i === index ? slot : s)))
    } catch (cause) {
      if (job === jobs.current[index]) {
        setError(cause instanceof Error ? cause.message : 'That photo could not be opened.')
      }
    } finally {
      if (job === jobs.current[index]) setBusyAt(index, '')
    }
  }

  async function toggleBackground(index: number, on: boolean, again = false) {
    const slot = slots[index]
    if (!slot) return
    const job = ++jobs.current[index]
    setError('')
    try {
      const cut = !on
        ? { mask: slot.mask, note: slot.note, image: slot.original }
        : slot.mask && !again
          ? { mask: slot.mask, note: slot.note, image: applyMask(slot.original, slot.mask, slot.trim) }
          : await cutOut(index, slot.original, slot.trim)
      if (job !== jobs.current[index]) return
      // If the layout changed to circles meanwhile, keep the whole photo
      if (circleRadius(latest.current)) updateSlot(index, (s) => ({ ...s, mask: cut.mask, note: cut.note }))
      else updateSlot(index, (s) => ({ ...s, ...cut, removeBackground: on }))
    } catch (cause) {
      console.error(cause)
      setError('The background could not be removed. Check your connection and try again.')
    } finally {
      if (job === jobs.current[index]) setBusyAt(index, '')
    }
  }

  function changeLayout(change: Partial<Layout>) {
    const before = circleRadius(text)
    const after = circleRadius({ ...text, ...change })
    setText((t) => ({ ...t, ...change }))
    if (before === after) return
    setSlots((all) =>
      all.map((slot) => {
        if (!slot) return null
        if (before && after) {
          // Keep the crop when the circles only change size
          const ratio = after / before
          return {
            ...slot,
            x: slot.x * ratio,
            y: slot.y * ratio,
            scale: slot.scale * ratio,
            baseScale: slot.baseScale * ratio,
          }
        }
        // Circles use the whole photo, a single speaker uses the cut-out
        const cut = !after && slot.mask !== null
        const image = cut && slot.mask ? applyMask(slot.original, slot.mask, slot.trim) : slot.original
        return { ...slot, image, removeBackground: cut, ...place(image, after) }
      }),
    )
  }

  function startAgain() {
    jobs.current = jobs.current.map((n) => n + 1)
    setText(EMPTY)
    setSlots(each(null))
    setBusy(each(''))
    setError('')
  }

  function download() {
    setError('')
    canvasRef.current?.toBlob((blob) => {
      if (!blob) {
        setError('The banner could not be saved. Try a smaller photo.')
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName(text)
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    }, 'image/png')
  }

  // Dragging a photo on the banner
  function pointOnBanner(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) * WIDTH) / box.width,
      y: ((e.clientY - box.top) * HEIGHT) / box.height,
    }
  }
  function photoAt({ x, y }: { x: number; y: number }) {
    if (!single) {
      for (let i = circles.current.length - 1; i >= 0; i--) {
        const circle = circles.current[i]
        if (slots[i] && Math.hypot(x - circle.x, y - circle.y) <= circle.r) return i
      }
      return -1
    }
    const s = slots[0]
    if (!s) return -1
    const inside =
      Math.abs(x - s.x) <= (s.image.width * s.scale) / 2 &&
      Math.abs(y - s.y) <= (s.image.height * s.scale) / 2
    return inside ? 0 : -1
  }
  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const point = pointOnBanner(e)
    const index = photoAt(point)
    if (index < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { index, ...point }
  }
  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const point = pointOnBanner(e)
    const from = drag.current
    if (!from) {
      setOver(photoAt(point))
      return
    }
    drag.current = { index: from.index, ...point }
    updateSlot(from.index, (s) => ({ ...s, x: s.x + point.x - from.x, y: s.y + point.y - from.y }))
  }
  const endDrag = () => {
    drag.current = null
  }

  const shown = Array.from({ length: count }, (_, i) => i)
  const missing = [
    !text.title.trim() && 'a title',
    shown.some((i) => !text.names[i].trim()) && (single ? 'a speaker name' : 'a name for every speaker'),
    shown.some((i) => !slots[i]) && (single ? 'a photo' : 'a photo for every speaker'),
  ].filter(Boolean)
  const working = shown.some((i) => busy[i])

  return (
    <main className="min-h-screen bg-white pb-16 pt-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">Banner maker</h1>
            <p className="mt-2 text-gray-600">
              Speaker banners for Meetup, 1920 x 1080.
            </p>
          </div>
          <button
            type="button"
            onClick={startAgain}
            className="rounded-full border border-gray-300 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
          >
            Start again
          </button>
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section aria-label="Preview" className="lg:order-2">
            <div className="lg:sticky lg:top-24">
              <canvas
                ref={canvasRef}
                width={WIDTH}
                height={HEIGHT}
                role="img"
                aria-label="Banner preview"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className={`block aspect-video w-full rounded-lg bg-[#f0f1f3] shadow-xl ring-1 ring-gray-200 ${
                  over >= 0 ? 'cursor-move touch-none' : ''
                }`}
              />
              <div aria-live="polite" className="min-h-6 pt-4 text-sm">
                {error && <p className="font-medium text-red-700">{error}</p>}
                {!error && shown.map((i) => busy[i] && <p key={i} className="text-purple-700">{busy[i]}</p>)}
                {!error && !working && shown.some((i) => slots[i]) && (
                  <p className="text-gray-600">Drag a photo to move it.</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-4">
                <button
                  type="button"
                  onClick={download}
                  disabled={missing.length > 0 || working || !assets}
                  className="rounded-full bg-gradient-to-r from-purple-600 to-pink-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:from-purple-700 hover:to-pink-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:from-gray-300 disabled:to-gray-300 disabled:text-gray-600"
                >
                  Download PNG
                </button>
                {missing.length > 0 && !working && (
                  <p className="text-sm text-gray-600">Still needs {missing.join(', ')}.</p>
                )}
              </div>
            </div>
          </section>

          <form onSubmit={(e) => e.preventDefault()} className="space-y-6 lg:order-1">
            <fieldset>
              <legend className={labelClass}>Number of speakers</legend>
              <div className="grid grid-cols-6 gap-2">
                {Array.from({ length: MAX_SPEAKERS }, (_, i) => i + 1).map((n) => (
                  <label key={n} className={choiceClass}>
                    <input
                      type="radio"
                      name="count"
                      value={n}
                      checked={count === n}
                      onChange={() => changeLayout({ count: n })}
                      className="sr-only"
                    />
                    {n}
                  </label>
                ))}
              </div>
            </fieldset>

            {count === 3 && (
              <fieldset>
                <legend className={labelClass}>Photos</legend>
                <div className="grid grid-cols-2 gap-2">
                  {[false, true].map((stacked) => (
                    <label key={String(stacked)} className={choiceClass}>
                      <input
                        type="radio"
                        name="stacked"
                        value={stacked ? 'stacked' : 'row'}
                        checked={text.stacked === stacked}
                        onChange={() => changeLayout({ stacked })}
                        className="sr-only"
                      />
                      {stacked ? 'Stacked on the right' : 'In a row'}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div>
              <label htmlFor="title" className={labelClass}>
                Title
              </label>
              <textarea
                id="title"
                rows={2}
                maxLength={120}
                value={text.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="Built to Scale, Not to Break"
                className={fieldClass}
              />
              <p className="mt-2 text-sm text-gray-600">Press Enter to choose where a line breaks.</p>
            </div>

            <div>
              <label htmlFor="titleScale" className={labelClass}>
                Title size
              </label>
              <input
                id="titleScale"
                type="range"
                min={0.7}
                max={1.3}
                step={0.01}
                value={text.titleScale}
                onChange={(e) => set('titleScale', Number(e.target.value))}
                className="h-6 w-full accent-purple-600"
              />
            </div>

            <div>
              <label htmlFor="subtitle" className={labelClass}>
                Subtitle (optional)
              </label>
              <textarea
                id="subtitle"
                rows={2}
                maxLength={140}
                value={text.subtitle}
                onChange={(e) => set('subtitle', e.target.value)}
                placeholder="Designing for Reality, Supporting Ambition"
                className={fieldClass}
              />
            </div>

            {shown.map((i) => {
              const slot = slots[i]
              const who = single ? 'Speaker' : `Speaker ${i + 1}`
              return (
                <div key={i} className="space-y-4 border-t border-gray-200 pt-6">
                  <div>
                    <label htmlFor={`name${i}`} className={labelClass}>
                      {who} name
                    </label>
                    <input
                      id={`name${i}`}
                      type="text"
                      maxLength={60}
                      autoComplete="off"
                      value={text.names[i]}
                      onChange={(e) => setAt('names', i, e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  {count !== 2 && (
                    <div>
                      <label htmlFor={`role${i}`} className={labelClass}>
                        {single ? 'Role or company (optional)' : `${who} role or company (optional)`}
                      </label>
                      <textarea
                        id={`role${i}`}
                        rows={row || single ? 2 : 1}
                        maxLength={single ? 90 : 60}
                        value={text.roles[i]}
                        onChange={(e) => setAt('roles', i, e.target.value)}
                        placeholder={single ? 'Fractional CTO // Tech Advisor' : 'Founder, Company'}
                        className={fieldClass}
                      />
                    </div>
                  )}
                  {single && (
                    <div>
                      <label htmlFor="passcode" className={labelClass}>
                        Passcode
                      </label>
                      <input
                        id="passcode"
                        type="password"
                        autoComplete="off"
                        value={passcode}
                        onChange={(e) => changePasscode(e.target.value)}
                        aria-describedby="passcode-help"
                        className={fieldClass}
                      />
                      <p id="passcode-help" className="mt-2 text-sm text-gray-600">
                        Needed for the best cut-out. The photo is sent to Hugging Face to remove its background. Leave
                        this empty to keep the photo on your computer.
                      </p>
                    </div>
                  )}
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      addPhoto(i, e.dataTransfer.files[0])
                    }}
                  >
                    <label
                      htmlFor={`photo${i}`}
                      className="flex min-h-20 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-gray-300 px-4 py-3 text-center text-sm font-medium text-purple-700 hover:bg-purple-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500"
                    >
                      {slot ? 'Change photo' : 'Choose a photo or drop it here'}
                      <input
                        id={`photo${i}`}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          addPhoto(i, e.target.files?.[0])
                          e.target.value = ''
                        }}
                      />
                    </label>
                  </div>
                  {slot && (
                    <>
                      <div>
                        <label htmlFor={`size${i}`} className={labelClass}>
                          Photo size
                        </label>
                        <input
                          id={`size${i}`}
                          type="range"
                          min={0.5}
                          max={2.5}
                          step={0.01}
                          value={slot.scale / slot.baseScale}
                          onChange={(e) => {
                            const scale = Number(e.target.value) * slot.baseScale
                            updateSlot(i, (s) => {
                              // Grow from the bottom edge, or from the middle of the circle
                              const anchorX = single ? s.x : 0
                              const anchorY = single ? HEIGHT : 0
                              const ratio = scale / s.scale
                              return {
                                ...s,
                                scale,
                                x: anchorX + (s.x - anchorX) * ratio,
                                y: anchorY + (s.y - anchorY) * ratio,
                              }
                            })
                          }}
                          className="h-6 w-full accent-purple-600"
                        />
                      </div>
                      {single && (
                        <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-gray-700">
                          <input
                            type="checkbox"
                            id={`cut${i}`}
                            checked={slot.removeBackground}
                            disabled={Boolean(busy[i])}
                            onChange={(e) => toggleBackground(i, e.target.checked)}
                            className="h-5 w-5 accent-purple-600"
                          />
                          Remove the background
                        </label>
                      )}
                      {single && slot.removeBackground && slot.note && !busy[i] && (
                        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
                          <p>{slot.note}</p>
                          <button
                            type="button"
                            onClick={() => toggleBackground(i, true, true)}
                            className="mt-3 min-h-11 rounded-full border border-amber-700 px-4 font-semibold hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                          >
                            Try again
                          </button>
                        </div>
                      )}
                      {single && slot.removeBackground && (
                        <div>
                          <label htmlFor={`trim${i}`} className={labelClass}>
                            Trim the edges
                          </label>
                          <input
                            id={`trim${i}`}
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={slot.trim}
                            onChange={(e) => {
                              const trim = Number(e.target.value)
                              updateSlot(i, (s) =>
                                s.mask ? { ...s, trim, image: applyMask(s.original, s.mask, trim) } : s,
                              )
                            }}
                            className="h-6 w-full accent-purple-600"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}

            {count === 2 && (
              <div className="border-t border-gray-200 pt-6">
                <label htmlFor="sharedRole" className={labelClass}>
                  Roles or companies (optional)
                </label>
                <textarea
                  id="sharedRole"
                  rows={2}
                  maxLength={90}
                  value={text.sharedRole}
                  onChange={(e) => set('sharedRole', e.target.value)}
                  placeholder="Fractional CTO // Tech Advisor"
                  className={fieldClass}
                />
              </div>
            )}
          </form>
        </div>
      </div>
    </main>
  )
}
