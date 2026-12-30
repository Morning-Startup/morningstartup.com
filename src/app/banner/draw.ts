// Draws the 2027 banners. Sizes and positions come from the designs at
// https://claude.ai/artifact/RVGNX44s7nTDXAxFFQkgXB

import type { Head } from './head'

export const WIDTH = 1920
export const HEIGHT = 1080
export const MAX_SPEAKERS = 6

const INK = '#0a0a0a'
const HOT = '#ff1f85'
const SOFT = '#ff7fc0'
const WHITE = '#ffffff'
const GREY = '#4a4a4a'
const DARK_PINK = '#5c0f33'

const TITLE_TRACKING = -0.04
const MARK_ROOM = 0.05
const SUBTITLE_TRACKING = -0.025

export type Template = 'mug' | 'lanyard' | 'highlighter'

export type Photo = {
  image: HTMLCanvasElement
  head: Head
  /** How far someone has moved the photo, in heads */
  dx: number
  dy: number
  zoom: number
}

export type Banner = {
  template: Template
  /** Smack my pitch up, which has no speakers */
  pitchNight: boolean
  /** 1 to 6 speakers */
  count: number
  title: string
  subtitle: string
  names: string[]
  roles: string[]
  titleScale: number
  /** Which words of the title are marked, for the highlighter */
  highlight: number[]
  photos: (Photo | null)[]
}

export type Logos = Record<'original' | 'reversed' | 'white', CanvasImageSource>

/** Where a speaker ended up, for dragging. */
export type Spot = {
  x: number
  y: number
  size: number
  /** The furthest up it can go, in heads, before a gap shows underneath */
  minDy: number
}

type Ctx = CanvasRenderingContext2D

// ---------- Text

let family = 'Inter, sans-serif'

function setFont(ctx: Ctx, size: number, weight: number) {
  ctx.font = `${weight} ${size}px ${family}`
}

/** Loads Inter in every weight and letter the banner needs. */
export async function loadFonts(fontFamily: string, text: string) {
  family = fontFamily
  // Only the first font. The stand-ins after it may not exist on this computer.
  const [main] = fontFamily.split(',')
  await Promise.all(
    [500, 600, 800, 900].map((weight) => document.fonts.load(`${weight} 40px ${main}`, `Aa${text}`)),
  )
}

// Letter spacing is done by hand because Safari has no canvas letterSpacing.
// Each word is measured whole to keep its kerning, but spaces stay full width.
function measure(ctx: Ctx, text: string, spacing: number) {
  return text
    .split(/( )/)
    .reduce((sum, word) => sum + ctx.measureText(word).width + Array.from(word).length * spacing, 0)
}

function drawRun(ctx: Ctx, text: string, x: number, y: number, spacing: number) {
  let left = x
  for (const word of text.split(/( )/)) {
    let before = ''
    Array.from(word).forEach((char, i) => {
      const offset = ctx.measureText(before + char).width - ctx.measureText(char).width
      ctx.fillText(char, left + offset + i * spacing, y)
      before += char
    })
    left += measure(ctx, word, spacing)
  }
}

/** The baseline of a line of Inter that starts at `top`. */
const baseline = (top: number, size: number, leading: number) => top + size * (leading / 2 + 0.364)

type Word = { text: string; marked: boolean }
type Line = { words: Word[]; width: number }

/** Neighbouring words that are drawn together, all highlighted or all plain. */
function toRuns(words: Word[]) {
  const runs: Word[] = []
  for (const word of words) {
    const last = runs[runs.length - 1]
    if (last?.marked === word.marked) last.text += ` ${word.text}`
    else runs.push({ ...word })
  }
  return runs
}

export const titleWords = (title: string) => title.split(/\s+/).filter(Boolean)

/** Breaks text into lines. A new line in the text always starts a new line. */
function wrap(ctx: Ctx, text: string, spacing: number, maxWidth: number, marked: number[] = []): Line[] {
  // Highlighted words need a little room on each side
  const room = (spacing / TITLE_TRACKING) * MARK_ROOM * 2
  const width = (words: Word[]) =>
    measure(ctx, words.map((w) => w.text).join(' '), spacing) -
    spacing +
    toRuns(words).filter((run) => run.marked).length * room
  const lines: Line[] = []
  let index = 0
  for (const paragraph of text.trim().split('\n')) {
    let words: Word[] = []
    for (const part of paragraph.split(/\s+/).filter(Boolean)) {
      const word = { text: part, marked: marked.includes(index++) }
      if (words.length && width([...words, word]) > maxWidth) {
        lines.push({ words, width: width(words) })
        words = []
      }
      words.push(word)
    }
    if (words.length) lines.push({ words, width: width(words) })
  }
  return lines
}

const lineText = (line: Line) => line.words.map((w) => w.text).join(' ')

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number | number[]) {
  const [tl, tr, br, bl] = (typeof radius === 'number' ? Array<number>(4).fill(radius) : radius).map((r) =>
    Math.min(r, w / 2, h / 2),
  )
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.arcTo(x + w, y, x + w, y + h, tr)
  ctx.arcTo(x + w, y + h, x, y + h, br)
  ctx.arcTo(x, y + h, x, y, bl)
  ctx.arcTo(x, y, x + w, y, tl)
  ctx.closePath()
}

/** One line of the title, with any marked words in white on a pink block. */
function drawTitleLine(
  ctx: Ctx,
  line: Line,
  x: number,
  top: number,
  size: number,
  leading: number,
  tilt = -1.5,
) {
  const spacing = size * TITLE_TRACKING
  const y = baseline(top, size, leading)
  const ink = ctx.fillStyle
  const plain: { text: string; x: number }[] = []
  let runX = x
  for (const { text: run, marked } of toRuns(line.words)) {
    if (marked) runX += size * MARK_ROOM
    if (marked) {
      const width = measure(ctx, run, spacing) - spacing
      const left = runX - size * 0.1
      const boxWidth = width + size * 0.2
      const height = size * (leading + 0.1)
      ctx.save()
      ctx.translate(left + boxWidth / 2, top + height / 2)
      ctx.rotate((tilt * Math.PI) / 180)
      ctx.translate(-left - boxWidth / 2, -top - height / 2)
      ctx.fillStyle = HOT
      roundedRect(
        ctx,
        left,
        top,
        boxWidth,
        height,
        [0.05, 0.16, 0.07, 0.18].map((r) => r * size),
      )
      ctx.fill()
      ctx.fillStyle = WHITE
      drawRun(ctx, run, runX, y, spacing)
      ctx.restore()
    } else {
      plain.push({ text: run, x: runX })
    }
    runX += measure(ctx, `${run} `, spacing) + (marked ? size * MARK_ROOM : 0)
  }
  ctx.fillStyle = ink
  plain.forEach((run) => drawRun(ctx, run.text, run.x, y, spacing))
}

type Heading = {
  x?: number
  y: number
  width: number
  size: number
  leading?: number
  gap?: number
  subtitleSize: number
  subtitleWidth?: number
  /** The heading shrinks until it ends above this */
  bottom: number
  colour: string
  subtitleColour: string
}

function drawHeading(ctx: Ctx, banner: Banner, h: Heading) {
  const { x = 84, leading = 1, y } = h
  const marked = banner.template === 'highlighter' ? banner.highlight : []

  let size = h.size * banner.titleScale
  let subtitleSize = h.subtitleSize
  let title: Line[]
  let subtitle: Line[]
  let gap: number
  for (;;) {
    setFont(ctx, subtitleSize, 600)
    subtitle = wrap(ctx, banner.subtitle, subtitleSize * SUBTITLE_TRACKING, h.subtitleWidth ?? h.width)
    setFont(ctx, size, 900)
    title = wrap(ctx, banner.title, size * TITLE_TRACKING, h.width, marked)
    gap = h.gap ?? size * 0.2
    const height =
      title.length * size * leading + (subtitle.length ? gap + subtitle.length * subtitleSize * 1.15 : 0)
    const fits = y + height <= h.bottom && title.every((l) => l.width <= h.width)
    if (fits || size <= 40) break
    size -= 2
    subtitleSize = Math.max(30, Math.min(subtitleSize, size * 0.8))
  }

  ctx.fillStyle = h.colour
  title.forEach((line, i) => drawTitleLine(ctx, line, x, y + i * size * leading, size, leading))
  setFont(ctx, subtitleSize, 600)
  ctx.fillStyle = h.subtitleColour
  const under = y + title.length * size * leading + gap
  subtitle.forEach((line, i) =>
    drawRun(
      ctx,
      lineText(line),
      x,
      baseline(under + i * subtitleSize * 1.15, subtitleSize, 1.15),
      subtitleSize * SUBTITLE_TRACKING,
    ),
  )
}

type Caption = {
  nameSize: number
  roleSize: number
  width: number
  height: number
  colour: string
  roleColour: string
  /** Heavier where the role is white on pink, so it stays readable */
  roleWeight?: number
  /** First name on one line and the rest on the next */
  split: boolean
}

/** Names and roles for every speaker, shrunk together until they all fit. */
function fitCaptions(ctx: Ctx, banner: Banner, style: Caption) {
  let { nameSize, roleSize } = style
  for (;;) {
    const people = Array.from({ length: banner.count }, (_, i) => {
      const name = banner.names[i].trim().replace(/\s+/g, ' ')
      const space = name.indexOf(' ')
      const names = style.split && space > 0 ? [name.slice(0, space), name.slice(space + 1)] : [name]
      setFont(ctx, nameSize, 800)
      const widest = Math.max(...names.map((n) => measure(ctx, n, nameSize * -0.03)))
      setFont(ctx, roleSize, style.roleWeight ?? 500)
      const roles = wrap(ctx, banner.roles[i], roleSize * -0.01, style.width)
      const height =
        names.length * nameSize * 1.02 + (roles.length ? nameSize * 0.12 + roles.length * roleSize * 1.15 : 0)
      return { names, roles, height, width: Math.max(widest, ...roles.map((r) => r.width)) }
    })
    const fits = people.every((p) => p.width <= style.width && p.height <= style.height)
    if (fits || nameSize <= 16) return { nameSize, roleSize, people, ...pick(style) }
    nameSize -= 1
    roleSize = Math.max(14, Math.min(roleSize, nameSize * 0.72))
  }
}
const pick = ({ colour, roleColour, roleWeight = 500 }: Caption) => ({ colour, roleColour, roleWeight })

/** `x` is the middle of the caption, or its left edge if `align` is left. */
function drawCaption(
  ctx: Ctx,
  fitted: ReturnType<typeof fitCaptions>,
  index: number,
  x: number,
  top: number,
  align: 'centre' | 'left' = 'centre',
) {
  const { nameSize, roleSize, people } = fitted
  const { names, roles } = people[index]
  let y = top
  const put = (text: string, size: number, leading: number, tracking: number) => {
    const spacing = size * tracking
    const left = align === 'left' ? x : x - (measure(ctx, text, spacing) - spacing) / 2
    drawRun(ctx, text, left, baseline(y, size, leading), spacing)
    y += size * leading
  }
  setFont(ctx, nameSize, 800)
  ctx.fillStyle = fitted.colour
  names.forEach((n) => put(n, nameSize, 1.02, -0.03))
  y += nameSize * 0.12
  setFont(ctx, roleSize, fitted.roleWeight)
  ctx.fillStyle = fitted.roleColour
  roles.forEach((r) => put(lineText(r), roleSize, 1.15, -0.01))
}

// ---------- Pictures

// The mug from the logo, on a 712 x 851 grid
const MUG = [
  'M33 264 H545 C565 264 580 281 577 301 L511 776 C505 819 475 851 432 851 H152 C109 851 76 819 70 779 L1 301 C-2 281 13 264 33 264 Z',
  'M560 361 H617 C675 361 719 410 712 466 L693 600 C686 650 646 687 598 687 H515 L524 622 H597 C613 622 626 610 628 594 L647 461 C649 442 636 427 617 427 H551 Z',
]
const STEAM = [
  [125, 100],
  [255, 44],
  [385, 0],
]

/** The logo mug and its steam. `x` and `rim` are the left and top of the rim. */
function drawMug(ctx: Ctx, x: number, rim: number, width: number, colour: string, alpha = 1) {
  const scale = width / 577
  ctx.save()
  ctx.translate(x, rim - 264 * scale)
  ctx.scale(scale, scale)
  ctx.translate(356, 425.5)
  ctx.rotate((-10 * Math.PI) / 180)
  ctx.translate(-356, -425.5)
  ctx.globalAlpha = alpha
  ctx.fillStyle = colour
  // One path, so overlapping parts don't show when it is see-through
  const mug = new Path2D(MUG.join(' '))
  ctx.fill(mug)
  STEAM.forEach(([left, top]) => {
    roundedRect(ctx, left, top, 66, 199 - top, 33)
    ctx.fill()
  })
  ctx.restore()
}

/** A microphone. `x` and `y` are the top left of its head, `size` across. */
function drawMic(
  ctx: Ctx,
  {
    x,
    y,
    size,
    tilt,
    length,
    mesh,
    band,
  }: Record<'x' | 'y' | 'size' | 'tilt' | 'length', number> & {
    mesh: string
    band: string
  },
) {
  ctx.save()
  ctx.translate(x + size / 2, y + size / 2)
  ctx.rotate((tilt * Math.PI) / 180)
  ctx.scale(size / 188, size / 188)
  ctx.translate(-95, -88)
  ctx.fillStyle = INK
  ctx.fill(new Path2D(`M58 190 H132 L122 ${length} H68 Z`))
  ctx.fillStyle = band
  roundedRect(ctx, 34, 172, 122, 44, 22)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(95, 88, 94, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = mesh
  ctx.lineWidth = 8
  ctx.lineCap = 'round'
  ctx.stroke(
    new Path2D(
      'M62 27 L156 121 M39 48 L135 144 M27 82 L101 156 M128 27 L34 121 M151 48 L55 144 M163 82 L89 156',
    ),
  )
  ctx.restore()
}

function drawLogo(ctx: Ctx, logo: CanvasImageSource, x: number, y: number, width = 380) {
  ctx.drawImage(logo, x, y, width, (width * 254) / 1802)
}

/**
 * Draws someone standing on the line `floor`, with their chin `drop` heads
 * above it, or lower if the photo doesn't show that much of them.
 */
function drawPerson(
  ctx: Ctx,
  photo: Photo | null,
  { x, floor, size, drop, empty }: { x: number; floor: number; size: number; drop: number; empty: string },
): Spot {
  if (!photo) {
    // A plain outline until there is a photo
    ctx.fillStyle = empty
    const chin = floor - drop * size
    ctx.beginPath()
    ctx.ellipse(x, chin - size / 2, size * 0.36, size / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.save()
    ctx.beginPath()
    ctx.rect(x - size, 0, size * 2, floor)
    ctx.clip()
    ctx.beginPath()
    ctx.ellipse(x, floor, size * 0.85, drop * size * 0.85, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return { x, y: chin - size / 2, size, minDy: 0 }
  }
  const { image, head, dx, dy, zoom } = photo
  const scale = (size * zoom) / head.size
  const below = (head.bottom - head.chin) / head.size - 0.01
  const minDy = (Math.min(drop, below) - below) * zoom
  const chin = floor - Math.min(drop, below) * size * zoom + Math.max(dy, minDy) * size
  const centre = x + dx * size
  ctx.drawImage(
    image,
    centre - head.x * scale,
    chin - head.chin * scale,
    image.width * scale,
    image.height * scale,
  )
  return { x: centre, y: chin - (size * zoom) / 2, size: size * zoom, minDy }
}

// ---------- The logo mug and highlighter templates, with people in a line

type Lineup = {
  size: number
  xs: number[]
  nameSize: number
  roleSize: number
  /** The line people stand on */
  floor: number
  title: number
}

// Drawing from the outside in keeps the middle speakers in front
const ORDER: Record<number, number[]> = {
  1: [0],
  2: [1, 0],
  3: [0, 2, 1],
  4: [1, 0, 2, 3],
  5: [0, 4, 2, 1, 3],
  6: [0, 5, 2, 4, 1, 3],
}
const FIVE = [204, 582, 960, 1338, 1716]
const SIX = [193, 500, 807, 1113, 1420, 1727]
const LINEUPS: Record<'mug' | 'highlighter', Record<number, Lineup>> = {
  mug: {
    2: { size: 320, xs: [1262, 1722], nameSize: 54, roleSize: 36, floor: 840, title: 132 },
    3: { size: 262, xs: [1015, 1340, 1672], nameSize: 42, roleSize: 31, floor: 840, title: 140 },
    4: { size: 262, xs: [258, 725, 1195, 1662], nameSize: 46, roleSize: 34, floor: 850, title: 110 },
    5: { size: 262, xs: FIVE, nameSize: 41, roleSize: 30, floor: 850, title: 140 },
    6: { size: 232, xs: SIX, nameSize: 37, roleSize: 28, floor: 850, title: 176 },
  },
  highlighter: {
    2: { size: 335, xs: [1240, 1711], nameSize: 54, roleSize: 36, floor: 800, title: 128 },
    3: { size: 268, xs: [1000, 1330, 1672], nameSize: 42, roleSize: 31, floor: 810, title: 132 },
    4: { size: 265, xs: [250, 725, 1195, 1670], nameSize: 46, roleSize: 31, floor: 850, title: 112 },
    5: { size: 250, xs: FIVE, nameSize: 41, roleSize: 28, floor: 850, title: 140 },
    6: { size: 215, xs: SIX, nameSize: 37, roleSize: 25, floor: 850, title: 176 },
  },
}

function drawOne(ctx: Ctx, banner: Banner, logos: Logos): Spot[] {
  const mug = banner.template === 'mug'
  ctx.fillStyle = mug ? HOT : WHITE
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  if (mug) drawMug(ctx, 1010, 330, 760, SOFT)
  const spot = drawPerson(ctx, banner.photos[0], {
    x: 1440,
    floor: HEIGHT,
    size: mug ? 430 : 500,
    drop: mug ? 0.81 : 0.76,
    empty: mug ? '#c4146a' : '#d9d9d9',
  })
  const role = banner.roles[0].trim()
  const captionTop = role ? 770 : 800
  drawHeading(ctx, banner, {
    y: mug ? 76 : 70,
    width: mug ? 880 : 960,
    size: 164,
    leading: mug ? 1.05 : 1.14,
    gap: mug ? undefined : 26,
    subtitleSize: mug ? 56 : 58,
    subtitleWidth: 860,
    bottom: captionTop - 30,
    colour: mug ? WHITE : INK,
    subtitleColour: mug ? WHITE : INK,
  })
  const caption = fitCaptions(ctx, banner, {
    nameSize: 64,
    roleSize: 38,
    width: 760,
    height: 165,
    colour: mug ? WHITE : INK,
    roleColour: mug ? WHITE : GREY,
    roleWeight: mug ? 600 : 500,
    split: false,
  })
  drawCaption(ctx, caption, 0, 88, captionTop, 'left')
  drawLogo(ctx, mug ? logos.white : logos.original, 90, 962)
  return [spot]
}

function drawLineup(ctx: Ctx, banner: Banner, logos: Logos): Spot[] {
  const { count } = banner
  const mug = banner.template === 'mug'
  if (count === 1) return drawOne(ctx, banner, logos)
  const { size, xs, nameSize, roleSize, floor, title } = LINEUPS[mug ? 'mug' : 'highlighter'][count]
  const panel = count > 3
  const dark = mug && panel

  ctx.fillStyle = !mug ? WHITE : dark ? INK : HOT
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  if (dark) drawMug(ctx, 960, 330, 760, DARK_PINK)
  else if (mug) drawMug(ctx, count === 2 ? 1060 : 1020, 330, count === 2 ? 700 : 720, SOFT)

  const spots: Spot[] = []
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, WIDTH, floor)
  ctx.clip()
  for (const i of ORDER[count]) {
    spots[i] = drawPerson(ctx, banner.photos[i], {
      x: xs[i],
      floor,
      size,
      drop: 0.6,
      empty: !mug ? '#d9d9d9' : dark ? '#3a3a3a' : '#c4146a',
    })
  }

  ctx.restore()

  // The strip with the names
  const left = mug || panel ? 0 : count === 2 ? 900 : 800
  ctx.fillStyle = !mug ? WHITE : dark ? HOT : INK
  ctx.fillRect(left, floor, WIDTH - left, HEIGHT - floor)
  if (!mug) {
    ctx.fillStyle = INK
    ctx.fillRect(left, floor, WIDTH - left, 12)
  }
  const top = floor + (mug ? 36 : 42)
  const step = xs[1] - xs[0]
  const caption = fitCaptions(ctx, banner, {
    nameSize,
    roleSize,
    // The outside names can't run off the edge
    width: Math.min(step - 24, 2 * Math.min(xs[0], WIDTH - xs[count - 1]) - 36),
    height: HEIGHT - top - 28,
    colour: mug ? WHITE : INK,
    roleColour: !mug ? GREY : dark ? WHITE : SOFT,
    roleWeight: dark ? 600 : 500,
    split: true,
  })
  xs.forEach((x, i) => drawCaption(ctx, caption, i, x, top))

  drawHeading(ctx, banner, {
    y: panel ? (mug ? 60 : 58) : 76,
    width: panel
      ? 1300
      : { mug: [850, 800], highlighter: [860, 780] }[mug ? 'mug' : 'highlighter'][count - 2],
    size: title,
    leading: mug ? 1 : panel ? 1.12 : 1.15,
    subtitleSize: panel ? 54 : 50,
    subtitleWidth: panel ? undefined : count === 3 ? 665 : 600,
    bottom: panel ? floor - size * 1.6 - 24 : mug ? floor - 30 : 930,
    colour: mug ? WHITE : INK,
    subtitleColour: !mug ? INK : dark ? SOFT : WHITE,
  })
  const logo = mug ? logos.reversed : logos.original
  if (panel) drawLogo(ctx, logo, 1456, 84)
  else drawLogo(ctx, logo, 90, mug ? 936 : 962)
  return spots
}

// ---------- The lanyard template

type Badges = {
  xs: number[]
  tops: number[]
  width: number
  height: number
  photo: number
  size: number
  nameSize: number
  roleSize: number
  tilts: number[]
}

const spread = (count: number) => Array.from({ length: count }, (_, i) => 60 + (1800 / count) * (i + 0.5))
const TILTS = [2, -2, 1.5, -2.5, 2, -1.5]
const BADGES: Record<number, Badges> = {
  1: {
    xs: [1420],
    tops: [130],
    width: 640,
    height: 860,
    photo: 620,
    size: 378,
    nameSize: 72,
    roleSize: 38,
    tilts: [4],
  },
  2: {
    xs: [1130, 1610],
    tops: [250, 120],
    width: 410,
    height: 620,
    photo: 410,
    size: 244,
    nameSize: 52,
    roleSize: 34,
    tilts: [3, -3],
  },
  3: {
    xs: [965, 1318, 1671],
    tops: [330, 130, 290],
    width: 302,
    height: 496,
    photo: 304,
    size: 181,
    nameSize: 40,
    roleSize: 28,
    tilts: [2.5, -2, 3],
  },
  4: {
    xs: spread(4),
    tops: [60, 130, 40, 110],
    width: 350,
    height: 540,
    photo: 340,
    size: 214,
    nameSize: 45,
    roleSize: 29,
    tilts: TILTS,
  },
  5: {
    xs: spread(5),
    tops: [60, 170, 40, 150, 70],
    width: 304,
    height: 486,
    photo: 294,
    size: 183,
    nameSize: 40,
    roleSize: 27,
    tilts: TILTS,
  },
  6: {
    xs: spread(6),
    tops: [60, 170, 50, 160, 40, 140],
    width: 246,
    height: 428,
    photo: 242,
    size: 151,
    nameSize: 34,
    roleSize: 23,
    tilts: TILTS,
  },
}

function drawLanyards(ctx: Ctx, banner: Banner, logos: Logos): Spot[] {
  const { count } = banner
  const panel = count > 3
  ctx.fillStyle = WHITE
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  const b = BADGES[count]
  const { width: w, height: h } = b
  const pad = w * 0.06
  const inner = w - pad * 2
  const labelTop = b.photo + pad
  const caption = fitCaptions(ctx, banner, {
    nameSize: b.nameSize,
    roleSize: b.roleSize,
    width: w - pad * 1.4,
    height: h - labelTop - pad,
    colour: WHITE,
    roleColour: INK,
    split: count > 1,
  })

  const spots = b.xs.map((x, i) => {
    const top = b.tops[i]
    const angle = (b.tilts[i] * Math.PI) / 180
    ctx.save()
    // Badges swing from a point just above them
    ctx.translate(x, top - 80)
    ctx.rotate(angle)
    ctx.translate(-w / 2, 80)

    ctx.fillStyle = INK
    const strap = w * 0.085
    ctx.fillRect(w / 2 - strap / 2, -1000, strap, 1010)
    roundedRect(ctx, w / 2 - strap * 0.8, -34, strap * 1.6, 54, 12)
    ctx.fill()
    ctx.fillStyle = HOT
    roundedRect(ctx, 0, 0, w, h, w * 0.09)
    ctx.fill()

    ctx.save()
    roundedRect(ctx, pad, pad, inner, b.photo, w * 0.055)
    ctx.clip()
    ctx.fillStyle = WHITE
    ctx.fillRect(pad, pad, inner, b.photo)
    // Fill the badge from edge to edge: grow a little, then nudge sideways
    let { size } = b
    let nudge = 0
    const photo = banner.photos[i]
    if (photo) {
      const { head } = photo
      const toLeft = (head.x - head.left) / head.size
      const toRight = (head.right - head.x) / head.size
      const need = (inner / 2) * 1.03
      size = Math.min(b.size * 1.12, Math.max(b.size, need / Math.max(0.1, Math.min(toLeft, toRight))))
      const limit = inner * 0.12
      nudge = Math.max(0, need - toRight * size) - Math.max(0, need - toLeft * size)
      nudge = Math.max(-limit, Math.min(limit, nudge))
    }
    const spot = drawPerson(ctx, photo, {
      x: w / 2 + nudge,
      floor: pad + b.photo,
      size,
      drop: 0.42,
      empty: '#d9d9d9',
    })
    ctx.restore()

    const space = h - labelTop
    drawCaption(ctx, caption, i, w / 2, labelTop + (space - caption.people[i].height) / 2)
    ctx.restore()

    // Turn the spot back into banner coordinates
    const sx = spot.x - w / 2
    const sy = spot.y + 80
    return {
      x: x + sx * Math.cos(angle) - sy * Math.sin(angle),
      y: top - 80 + sx * Math.sin(angle) + sy * Math.cos(angle),
      size: spot.size,
      minDy: spot.minDy,
    }
  })

  drawHeading(ctx, banner, {
    y: panel ? { 4: 708, 5: 774, 6: 738 }[count as 4 | 5 | 6] : 76,
    width: panel ? 1330 : { 1: 900, 2: 770, 3: 700 }[count as 1 | 2 | 3],
    size: { 1: 164, 2: 130, 3: 126, 4: 110, 5: 140, 6: 190 }[count] ?? 110,
    leading: panel ? 0.98 : count === 1 ? 1.05 : 1,
    gap: panel ? 20 : undefined,
    subtitleSize: panel ? 54 : count === 1 ? 56 : 50,
    subtitleWidth: panel ? 1300 : { 1: 860, 2: 620, 3: 665 }[count as 1 | 2 | 3],
    bottom: panel ? 1048 : 930,
    colour: INK,
    subtitleColour: INK,
  })
  drawLogo(ctx, logos.original, panel ? 1456 : 90, 962)
  return spots
}

// ---------- Smack my pitch up

function drawSubtitle(
  ctx: Ctx,
  text: string,
  x: number,
  top: number,
  width: number,
  start: number,
  lines: number,
) {
  let size = start
  let wrapped: Line[]
  for (;;) {
    setFont(ctx, size, 600)
    wrapped = wrap(ctx, text, size * SUBTITLE_TRACKING, width)
    if ((wrapped.length <= lines && wrapped.every((l) => l.width <= width)) || size <= 24) break
    size -= 1
  }
  return {
    size,
    wrapped,
    draw: (centre = false) =>
      wrapped.forEach((line, i) =>
        drawRun(
          ctx,
          lineText(line),
          centre ? x + (width - line.width) / 2 : x,
          baseline(top + i * size * 1.15, size, 1.15),
          size * SUBTITLE_TRACKING,
        ),
      ),
  }
}

function drawPitchNight(ctx: Ctx, banner: Banner, logos: Logos) {
  const { template, subtitle } = banner
  const big = (text: string, x: number, top: number, size: number, tracking: number, leading: number) => {
    setFont(ctx, size, 900)
    drawRun(ctx, text, x, baseline(top, size, leading), size * tracking)
    return measure(ctx, text, size * tracking)
  }
  ctx.fillStyle = template === 'mug' ? HOT : WHITE
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  if (template === 'mug') {
    drawMug(ctx, 700, 330, 850, SOFT, 0.55)
    ctx.fillStyle = WHITE
    big('Smack my', 72, 34, 372, -0.055, 1)
    // The i in pitch is a microphone
    const p = big('p', 72, 402, 372, -0.055, 1)
    const after = 72 + p + 228
    const tch = big('tch', after, 402, 372, -0.055, 1)
    ctx.save()
    ctx.translate(after + tch + 84, 402 + 372 * 0.7)
    ctx.rotate((-9 * Math.PI) / 180)
    big('up', 0, -372 * 0.7, 372, -0.055, 1)
    ctx.restore()
    const k = 214 / 190
    drawMic(ctx, {
      x: 72 + p + 8 + k,
      y: 446 - 6 * k,
      size: 188 * k,
      tilt: 7,
      length: 900,
      mesh: SOFT,
      band: WHITE,
    })
    ctx.fillStyle = WHITE
    drawSubtitle(ctx, subtitle, 560, 912, 700, 48, 2).draw()
    drawLogo(ctx, logos.white, 1410, 944, 420)
    return
  }

  if (template === 'lanyard') {
    ctx.save()
    ctx.translate(960, 565)
    ctx.rotate((-5 * Math.PI) / 180)
    ctx.translate(-630, -395)
    ctx.fillStyle = INK
    ctx.fillRect(575, -900, 110, 920)
    ctx.fillStyle = HOT
    roundedRect(ctx, 0, 0, 1260, 790, 80)
    ctx.fill()
    ctx.fillStyle = WHITE
    roundedRect(ctx, 480, 44, 300, 46, 23)
    ctx.fill()
    ctx.fillStyle = INK
    roundedRect(ctx, 545, -40, 170, 112, 26)
    ctx.fill()
    ctx.fillStyle = WHITE
    ;['Smack my', 'pitch up'].forEach((line, i) => {
      setFont(ctx, 236, 900)
      const width = measure(ctx, line, 236 * -0.05)
      big(line, (1260 - width) / 2, 158 + i * 236 * 0.96, 236, -0.05, 0.96)
    })
    ctx.fillStyle = INK
    drawSubtitle(ctx, subtitle, 80, 662, 1100, 46, 2).draw(true)
    ctx.restore()
    drawLogo(ctx, logos.original, 1476, 985, 360)
    return
  }

  drawMic(ctx, { x: 1420, y: 190, size: 330, tilt: 14, length: 1100, mesh: WHITE, band: HOT })
  ctx.fillStyle = INK
  setFont(ctx, 264, 900)
  const smack: Line = { words: [{ text: 'Smack', marked: true }], width: 0 }
  drawTitleLine(ctx, smack, 89, 74, 264, 1.03, -4)
  ctx.fillStyle = INK
  big('my pitch', 84, 84 + 264 * 1.03, 264, -0.05, 1.03)
  big('up', 84, 84 + 264 * 2.06, 264, -0.05, 1.03)
  drawSubtitle(ctx, subtitle, 530, 752, 660, 50, 3).draw()
  drawLogo(ctx, logos.original, 90, 962)
}

/** Draws the banner and returns where each speaker's head ended up. */
export function drawBanner(ctx: Ctx, banner: Banner, logos: Logos): Spot[] {
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.textBaseline = 'alphabetic'
  let spots: Spot[] = []
  if (banner.pitchNight) drawPitchNight(ctx, banner, logos)
  else if (banner.template === 'lanyard') spots = drawLanyards(ctx, banner, logos)
  else spots = drawLineup(ctx, banner, logos)
  ctx.restore()
  return spots
}

/** Makes the white versions of the logo from the original. */
export function makeLogos(original: HTMLImageElement): Logos {
  const recolour = (from: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = original.naturalWidth
    canvas.height = original.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot draw the banner.')
    ctx.drawImage(original, 0, 0)
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = WHITE
    ctx.fillRect(from * canvas.width, 0, canvas.width, canvas.height)
    return canvas
  }
  // The mug takes up the first eighth of the logo
  return { original, white: recolour(0), reversed: recolour(0.13) }
}
