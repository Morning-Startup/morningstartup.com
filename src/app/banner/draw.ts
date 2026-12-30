// Draws the banner. Sizes and positions were measured from the 2026 banners.

export const WIDTH = 1920
export const HEIGHT = 1080

const BACKGROUND = '#f0f1f3'
const INK = '#2f2f2f'
const LEFT = 92
const FAMILY = 'Banner Heros'

const TITLE = { size: 108, tracking: -0.038, leading: 1.1, firstBaseline: 230 }
const SUBTITLE = { size: 61, tracking: -0.016, leading: 1.21 }
const SPEAKER = { size: 52, tracking: -0.005, leading: 1.2, firstBaseline: 623, lastBaseline: 830 }
const LOGO = { x: 97, y: 891, width: 575 }

export type LayoutName = 'one' | 'two'

export type Photo = {
  image: HTMLCanvasElement
  /** Centre of the photo on the banner */
  x: number
  y: number
  scale: number
}

export type Banner = {
  layout: LayoutName
  title: string
  subtitle: string
  names: string[]
  role: string
  titleScale: number
  photos: (Photo | null)[]
}

export const CIRCLES = [
  { x: 1606, y: 350, r: 232 },
  { x: 1373, y: 728, r: 232 },
]

type Run = { text: string; bold: boolean }

function setFont(ctx: CanvasRenderingContext2D, size: number, bold: boolean) {
  ctx.font = `${bold ? 700 : 400} ${size}px "${FAMILY}", Helvetica, Arial, sans-serif`
}

// Letter spacing is done by hand because Safari has no canvas letterSpacing.
// Measuring the text so far, rather than each letter, keeps the kerning.
function measure(ctx: CanvasRenderingContext2D, text: string, spacing: number) {
  return ctx.measureText(text).width + Array.from(text).length * spacing
}

function drawRun(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let before = ''
  Array.from(text).forEach((char, i) => {
    const offset = ctx.measureText(before + char).width - ctx.measureText(char).width
    ctx.fillText(char, x + offset + i * spacing, y)
    before += char
  })
}

function wrap(ctx: CanvasRenderingContext2D, text: string, spacing: number, maxWidth: number) {
  const lines: string[] = []
  for (const paragraph of text.trim().split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(ctx, next, spacing) > maxWidth) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

/** Breaks the title at the size it would normally be, then shrinks it to fit. */
function fitTitle(ctx: CanvasRenderingContext2D, banner: Banner, maxWidth: number) {
  const maxLines = banner.subtitle.trim() ? 3 : 4
  let size = TITLE.size * banner.titleScale
  for (;;) {
    setFont(ctx, size, true)
    const spacing = size * TITLE.tracking
    const lines = wrap(ctx, banner.title, spacing, maxWidth)
    const widest = Math.max(0, ...lines.map((l) => measure(ctx, l, spacing)))
    if (size <= 56 || (lines.length <= maxLines && widest <= maxWidth)) return { size, spacing, lines }
    size -= 2
  }
}

export function drawBanner(
  ctx: CanvasRenderingContext2D,
  banner: Banner,
  logo: CanvasImageSource | null,
) {
  ctx.save()
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  const paint = (photo: Photo) => {
    const w = photo.image.width * photo.scale
    const h = photo.image.height * photo.scale
    ctx.drawImage(photo.image, photo.x - w / 2, photo.y - h / 2, w, h)
  }

  if (banner.layout === 'one') {
    if (banner.photos[0]) paint(banner.photos[0])
  } else {
    CIRCLES.forEach((circle, i) => {
      const photo = banner.photos[i]
      if (!photo) return
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(circle.x, circle.y, circle.r + 10, 0, Math.PI * 2)
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.arc(circle.x, circle.y, circle.r, 0, Math.PI * 2)
      ctx.clip()
      paint(photo)
      ctx.restore()
    })
  }

  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  const maxWidth = banner.layout === 'one' ? 1110 : 1040

  // Title
  let y = TITLE.firstBaseline
  const title = fitTitle(ctx, banner, maxWidth)
  title.lines.forEach((line, i) => {
    if (i) y += title.size * TITLE.leading
    drawRun(ctx, line, LEFT, y, title.spacing)
  })

  // Subtitle
  if (banner.subtitle.trim()) {
    setFont(ctx, SUBTITLE.size, false)
    const spacing = SUBTITLE.size * SUBTITLE.tracking
    const lines = wrap(ctx, banner.subtitle, spacing, banner.layout === 'one' ? 960 : 1000)
    y += title.lines.length ? 104 : 0
    lines.forEach((line, i) => {
      if (i) y += SUBTITLE.size * SUBTITLE.leading
      drawRun(ctx, line, LEFT, y, spacing)
    })
  }

  // Speaker
  const names = banner.names.slice(0, banner.layout === 'one' ? 1 : 2).map((n) => n.trim()).filter(Boolean)
  const lines: Run[][] = []
  if (names.length) {
    lines.push([
      { text: 'With ', bold: false },
      ...names.flatMap((name, i) => [
        ...(i ? [{ text: ' and ', bold: false }] : []),
        { text: name, bold: true },
      ]),
    ])
  }
  setFont(ctx, SPEAKER.size, false)
  const spacing = SPEAKER.size * SPEAKER.tracking
  for (const line of wrap(ctx, banner.role, spacing, 900)) lines.push([{ text: line, bold: false }])

  const step = SPEAKER.size * SPEAKER.leading
  const latest = SPEAKER.lastBaseline - step * Math.max(0, lines.length - 1)
  y = Math.min(latest, Math.max(SPEAKER.firstBaseline, y + 135))
  for (const line of lines) {
    let x = LEFT
    for (const run of line) {
      setFont(ctx, SPEAKER.size, run.bold)
      drawRun(ctx, run.text, x, y, spacing)
      x += measure(ctx, run.text, spacing)
    }
    y += step
  }

  if (logo) ctx.drawImage(logo, LOGO.x, LOGO.y, LOGO.width, (LOGO.width * 254) / 1802)
  ctx.restore()
}

let fonts: Promise<unknown> | null = null

export function loadFonts() {
  if (!fonts) {
    fonts = Promise.all(
      [
        ['regular', '400'],
        ['bold', '700'],
      ].map(async ([file, weight]) => {
        const face = new FontFace(FAMILY, `url(/banner/fonts/texgyreheros-${file}.otf)`, { weight })
        document.fonts.add(await face.load())
      }),
    )
    fonts.catch(() => {
      fonts = null
    })
  }
  return fonts
}
