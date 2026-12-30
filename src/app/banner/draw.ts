// Draws the banner. Sizes and positions were measured from the 2026 banners.

export const WIDTH = 1920
export const HEIGHT = 1080

const BACKGROUND = '#f0f1f3'
const INK = '#2f2f2f'
const EMPTY_CIRCLE = '#dcdee3'
const LEFT = 92
const FAMILY = 'Banner Heros'

const TITLE = { size: 108, tracking: -0.038, leading: 1.1, firstBaseline: 230 }
const SUBTITLE = { size: 61, tracking: -0.016, leading: 1.21 }
const SPEAKER = { size: 52, tracking: -0.005, leading: 1.2, firstBaseline: 623, lastBaseline: 830 }
const LOGO = { x: 97, y: 891, width: 575 }

// Panels of three or more, in a row across the banner
const ROW = {
  title: { size: 102, bigSize: 116, firstBaseline: 193, maxWidth: 1740 },
  subtitle: { size: 55, gap: 87 },
  name: { size: 37, gap: 63, leading: 43 },
  role: { size: 30, leading: 36 },
  photoGap: 46,
  lastBaseline: 882,
  logoDrop: 30,
}
const ROWS: Record<number, { xs: number[]; y: number; r: number }> = {
  3: { xs: [420, 970, 1520], y: 527, r: 139 },
  4: { xs: [307, 757, 1207, 1656], y: 527, r: 139 },
  5: { xs: [239, 605, 972, 1338, 1704], y: 527, r: 139 },
  6: { xs: [204, 506, 809, 1111, 1413, 1715], y: 569, r: 115.5 },
}

// Overlapping circles down the right
const STACKS: Record<number, Circle[]> = {
  2: [
    { x: 1606, y: 350, r: 232 },
    { x: 1373, y: 728, r: 232 },
  ],
  3: [
    { x: 1643, y: 342, r: 235 },
    { x: 1312, y: 603, r: 235 },
    { x: 1643, y: 788, r: 235 },
  ],
}

export const MAX_SPEAKERS = 6

export type Layout = {
  /** 1 to 6 speakers */
  count: number
  /** Three speakers can be in a row or stacked. Other counts have one layout. */
  stacked: boolean
}

export type Circle = { x: number; y: number; r: number }

export const isRow = ({ count, stacked }: Layout) => count > 3 || (count === 3 && !stacked)

/** The size of each photo circle, or 0 when there is one speaker and no circle. */
export function circleRadius(layout: Layout) {
  if (layout.count === 1) return 0
  return isRow(layout) ? ROWS[layout.count].r : STACKS[layout.count][0].r
}

export type Photo = {
  image: HTMLCanvasElement
  /** Centre of the photo, measured from the middle of its circle if it has one */
  x: number
  y: number
  scale: number
}

export type Banner = Layout & {
  title: string
  subtitle: string
  names: string[]
  roles: string[]
  /** Two speakers share one line for their roles */
  sharedRole: string
  titleScale: number
  photos: (Photo | null)[]
}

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
function fitTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  startSize: number,
  maxWidth: number,
  fits: (lineCount: number, size: number) => boolean,
) {
  let size = startSize
  for (;;) {
    setFont(ctx, size, true)
    const spacing = size * TITLE.tracking
    const lines = wrap(ctx, text, spacing, maxWidth)
    const widest = Math.max(0, ...lines.map((l) => measure(ctx, l, spacing)))
    if (size <= 56 || (fits(lines.length, size) && widest <= maxWidth)) return { size, spacing, lines }
    size -= 2
  }
}

function drawPhoto(ctx: CanvasRenderingContext2D, photo: Photo, x = 0, y = 0) {
  const w = photo.image.width * photo.scale
  const h = photo.image.height * photo.scale
  ctx.drawImage(photo.image, x + photo.x - w / 2, y + photo.y - h / 2, w, h)
}

function drawCircle(ctx: CanvasRenderingContext2D, { x, y, r }: Circle, photo: Photo | null, ring: number) {
  const disc = (radius: number) => {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
  }
  if (ring) {
    ctx.fillStyle = '#fff'
    disc(r + ring)
    ctx.fill()
  }
  ctx.save()
  disc(r)
  ctx.clip()
  ctx.fillStyle = photo ? '#fff' : EMPTY_CIRCLE
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  if (photo) drawPhoto(ctx, photo, x, y)
  ctx.restore()
}

/** One speaker, or circles stacked on the right, with the text on the left. */
function drawBeside(ctx: CanvasRenderingContext2D, banner: Banner): Circle[] {
  const { count } = banner
  const circles = count === 1 ? [] : STACKS[count]
  if (count === 1) {
    if (banner.photos[0]) drawPhoto(ctx, banner.photos[0])
  } else {
    circles.forEach((circle, i) => drawCircle(ctx, circle, banner.photos[i], 10))
  }

  ctx.fillStyle = INK
  const three = count === 3
  const maxWidth = count === 1 ? 1110 : three ? 950 : 1040
  const subtitleWidth = count === 1 ? 960 : three ? 940 : 1000
  const subtitleSpacing = SUBTITLE.size * SUBTITLE.tracking
  setFont(ctx, SUBTITLE.size, false)
  const subtitle = wrap(ctx, banner.subtitle, subtitleSpacing, subtitleWidth)
  const subtitleStep = SUBTITLE.size * SUBTITLE.leading
  const subtitleHeight = subtitle.length ? 104 + (subtitle.length - 1) * subtitleStep : 0

  // Title. The list of three names needs more room below it.
  let y = three ? 205 : TITLE.firstBaseline
  const top = y
  const title = fitTitle(ctx, banner.title, TITLE.size * banner.titleScale, maxWidth, (n, size) =>
    three
      ? top + (n - 1) * size * TITLE.leading + subtitleHeight <= 520
      : n <= (subtitle.length ? 3 : 4),
  )
  title.lines.forEach((line, i) => {
    if (i) y += title.size * TITLE.leading
    drawRun(ctx, line, LEFT, y, title.spacing)
  })

  setFont(ctx, SUBTITLE.size, false)
  if (subtitle.length && title.lines.length) y += 104
  subtitle.forEach((line, i) => {
    if (i) y += subtitleStep
    drawRun(ctx, line, LEFT, y, subtitleSpacing)
  })

  // Speakers
  const names = banner.names.slice(0, count).map((n) => n.trim())
  const lines: Run[][] = []
  let size = SPEAKER.size
  let step = SPEAKER.size * SPEAKER.leading
  if (three) {
    step = 74.5
    lines.push([{ text: 'With', bold: false }])
    names.forEach((name, i) => {
      const role = banner.roles[i].trim().replace(/\s+/g, ' ')
      lines.push([
        { text: name, bold: true },
        ...(role ? [{ text: ` (${role})`, bold: false }] : []),
      ])
    })
    const width = (line: Run[]) =>
      line.reduce((sum, run) => {
        setFont(ctx, size, run.bold)
        return sum + measure(ctx, run.text, size * SPEAKER.tracking)
      }, 0)
    while (size > 20 && lines.some((line) => width(line) > 940)) size -= 1
  } else {
    const present = names.filter(Boolean)
    if (present.length) {
      lines.push([
        { text: 'With ', bold: false },
        ...present.flatMap((name, i) => [
          ...(i ? [{ text: ' and ', bold: false }] : []),
          { text: name, bold: true },
        ]),
      ])
    }
    setFont(ctx, size, false)
    const role = count === 1 ? banner.roles[0] : banner.sharedRole
    for (const line of wrap(ctx, role, size * SPEAKER.tracking, 900)) lines.push([{ text: line, bold: false }])
  }

  const spacing = size * SPEAKER.tracking
  const latest = SPEAKER.lastBaseline - step * Math.max(0, lines.length - 1)
  y = Math.min(latest, Math.max(SPEAKER.firstBaseline, y + 135))
  for (const line of lines) {
    let x = LEFT
    for (const run of line) {
      setFont(ctx, size, run.bold)
      drawRun(ctx, run.text, x, y, spacing)
      x += measure(ctx, run.text, spacing)
    }
    y += step
  }
  return circles
}

/** Three to six speakers in a row, each with their name and role underneath. */
function drawRow(ctx: CanvasRenderingContext2D, banner: Banner): Circle[] {
  const { count } = banner
  const { xs, y: usualY, r } = ROWS[count]
  const column = xs[1] - xs[0]
  // The words under each photo, which set how much room is left for the title
  const captions = (scale: number) => {
    const nameSize = ROW.name.size * scale
    const roleSize = ROW.role.size * scale
    const nameSpacing = nameSize * SPEAKER.tracking
    const roleSpacing = roleSize * SPEAKER.tracking
    const nameStep = ROW.name.leading * scale
    const roleStep = ROW.role.leading * scale

    setFont(ctx, nameSize, true)
    let names = xs.map((_, i) => wrap(ctx, banner.names[i], nameSpacing, Math.min(380, column - 60)))
    if (count === 6 && names.some((lines) => lines.length > 1)) {
      // Six are close together, so if one name needs two lines, break them all
      names = names.map((lines) => {
        const cut = lines.length === 1 ? lines[0].lastIndexOf(' ') : -1
        return cut > 0 ? [lines[0].slice(0, cut), lines[0].slice(cut + 1)] : lines
      })
    }
    const widestName = Math.max(...names.flat().map((line) => measure(ctx, line, nameSpacing)), 0)

    setFont(ctx, roleSize, false)
    const roles = xs.map((_, i) => wrap(ctx, banner.roles[i], roleSpacing, Math.min(340, column - 60)))
    const widestRole = Math.max(...roles.flat().map((line) => measure(ctx, line, roleSpacing)), 0)

    const below = Math.max(
      ...xs.map(
        (_, i) => ROW.name.gap + Math.max(0, names[i].length - 1) * nameStep + roles[i].length * roleStep,
      ),
    )
    return {
      nameSize,
      roleSize,
      nameSpacing,
      roleSpacing,
      nameStep,
      roleStep,
      names,
      roles,
      widest: Math.max(widestName, widestRole),
      lowestY: ROW.lastBaseline - below - r,
    }
  }

  setFont(ctx, ROW.subtitle.size, false)
  const subtitleSpacing = ROW.subtitle.size * SUBTITLE.tracking
  const subtitle = wrap(ctx, banner.subtitle, subtitleSpacing, ROW.title.maxWidth)
  const subtitleStep = ROW.subtitle.size * SUBTITLE.leading
  const subtitleHeight = subtitle.length ? ROW.subtitle.gap + (subtitle.length - 1) * subtitleStep : 0

  // How far down the photos have to sit to clear the title
  const clearOf = (lineCount: number, size: number) =>
    ROW.title.firstBaseline +
    Math.max(0, lineCount - 1) * size * TITLE.leading +
    subtitleHeight +
    (subtitle.length ? ROW.subtitle.size : size) * 0.21 +
    ROW.photoGap +
    r

  // Shrink the captions only if they would run into each other or the logo
  let scale = 1
  let caption = captions(scale)
  while (
    scale > 0.6 &&
    (caption.widest > column - 20 || caption.lowestY < clearOf(2, 56))
  ) {
    scale -= 0.04
    caption = captions(scale)
  }
  const { lowestY, names, roles, nameSpacing, roleSpacing } = caption

  const startSize = (count === 6 ? ROW.title.bigSize : ROW.title.size) * banner.titleScale
  const title = fitTitle(
    ctx,
    banner.title,
    startSize,
    ROW.title.maxWidth,
    (n, size) => clearOf(n, size) <= lowestY,
  )
  const y = Math.max(Math.min(usualY, lowestY), clearOf(title.lines.length, title.size))

  ctx.fillStyle = INK
  let baseline = ROW.title.firstBaseline
  setFont(ctx, title.size, true)
  title.lines.forEach((line, i) => {
    if (i) baseline += title.size * TITLE.leading
    drawRun(ctx, line, LEFT, baseline, title.spacing)
  })
  setFont(ctx, ROW.subtitle.size, false)
  if (subtitle.length) baseline += ROW.subtitle.gap
  subtitle.forEach((line, i) => {
    if (i) baseline += subtitleStep
    drawRun(ctx, line, LEFT, baseline, subtitleSpacing)
  })

  return xs.map((x, i) => {
    const circle = { x, y, r }
    drawCircle(ctx, circle, banner.photos[i], 0)
    ctx.fillStyle = INK
    let line = y + r + ROW.name.gap
    const centred = (text: string, spacing: number) =>
      drawRun(ctx, text, x - (measure(ctx, text, spacing) - spacing) / 2, line, spacing)
    setFont(ctx, caption.nameSize, true)
    names[i].forEach((text, n) => {
      if (n) line += caption.nameStep
      centred(text, nameSpacing)
    })
    setFont(ctx, caption.roleSize, false)
    roles[i].forEach((text) => {
      line += caption.roleStep
      centred(text, roleSpacing)
    })
    return circle
  })
}

/** Draws the banner and returns where the photo circles ended up. */
export function drawBanner(
  ctx: CanvasRenderingContext2D,
  banner: Banner,
  logo: CanvasImageSource | null,
): Circle[] {
  ctx.save()
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.textBaseline = 'alphabetic'

  const circles = isRow(banner) ? drawRow(ctx, banner) : drawBeside(ctx, banner)

  // Rows of photos need the extra room above the logo
  const logoY = LOGO.y + (isRow(banner) ? ROW.logoDrop : 0)
  if (logo) ctx.drawImage(logo, LOGO.x, logoY, LOGO.width, (LOGO.width * 254) / 1802)
  ctx.restore()
  return circles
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
