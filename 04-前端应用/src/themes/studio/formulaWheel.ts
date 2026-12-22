import { rect } from './graphics'
import {
  type C,
  arc,
  black,
  disc,
  fade,
  gold,
  heavy,
  label,
  mint,
  narrow,
  orange,
  rad,
  red,
  shape,
  ticks,
  tricolor,
  white,
} from './formulaGraphics'

export type Livery = 'rossa' | 'papaya' | 'silver' | 'charge'
const yellow = '#ffd42d'
const rims = {
  rossa: {
    frame:
      'M-53 -26L-33 -30L-27 -34H27L33 -30L53 -26L47 -16L37 -10L36 10L48 19L47 27L26 31L18 35H-18L-26 31L-47 27L-48 19L-36 10L-37 -10L-47 -16Z',
    grip: 'M40 -28Q46 -37 55 -31C63 -26 64 -13 63 0Q63 19 57 28Q52 35 42 31L38 27Q36 21 42 18Q49 14 49 6L49 -5Q49 -15 42 -18Q36 -22 40 -28Z',
    scale: 0.857,
    leds: 13,
    step: 3.66,
  },
  papaya: {
    frame:
      'M-53 -26L-32 -26L-24 -33H24L32 -26H53L46 -14L34 -9L31 4L47 17L47 22L28 24L18 32H-18L-28 24L-47 22L-47 17L-31 4L-34 -9L-46 -14Z',
    grip: 'M38 -24L45 -30L55 -29Q60 -27 62 -17L65 6L63 23L58 28L47 26L43 20L46 11L48 4L46 -10L38 -17Z',
    scale: 0.82,
    leds: 11,
    step: 3.8,
  },
  silver: {
    frame:
      'M-51 -25 Q-50 -32 -40 -30 L-28 -28 L-23 -34 Q-22 -35 -18 -35 H18 Q22 -35 23 -34 L28 -28 L40 -30 Q50 -32 51 -25 L49 -16 L36 -11 L32 -2 L32 9 L39 18 L49 20 L50 26 L33 29 L22 28 L18 32 H-18 L-22 28 L-33 29 L-50 26 L-49 20 L-39 18 L-32 9 L-32 -2 L-36 -11 L-49 -16Z',
    grip: 'M-53 -31 Q-47 -35 -40 -29 L-37 -25 Q-36 -19 -42 -15 Q-47 -11 -46 -4 L-44 8 Q-43 13 -39 15 L-39 23 Q-39 29 -46 32 Q-53 35 -57 29 Q-62 21 -62 3 Q-63 -17 -58 -26 Q-57 -29 -53 -31Z',
    scale: 0.91,
    leds: 11,
    step: 4,
  },
  charge: {
    frame:
      'M-53 -22L-43 -29L-31 -27Q-28 -35 -20 -36H20Q28 -35 31 -27L43 -29L53 -22L38 -14L35 -2L39 13L51 24L42 29H22L13 36H-13L-22 29H-42L-51 24L-39 13L-35 -2L-38 -14Z',
    grip: 'M42 -27Q53 -38 60 -24Q66 -9 63 9L60 23Q55 35 44 30L36 26L39 19Q48 15 49 5L49 -7L44 -15L38 -18Q35 -23 42 -27Z',
    scale: 0.923,
    leds: 11,
    step: 3.8,
  },
}
function stroke(c: C, d: string, color: string, width: number) {
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke(new Path2D(d))
}
function key(c: C, x: number, y: number, color: string, r = 3.15) {
  disc(c, x, y, r + 1.55, '#8996a1')
  disc(c, x, y, r + 1.15, black)
  disc(c, x, y, r, color)
  disc(c, x - 0.6, y - r * 0.65, r * 0.21, '#ffffffbd')
}
function dial(c: C, x: number, y: number, r: number, color: string, angle: number, bright = false) {
  c.save()
  c.translate(x, y)
  c.scale(r / 10, r / 10)
  disc(c, 0, 0, 10, '#070a0e')
  arc(c, 8, -148, 148, color, 2.1)
  ticks(c, 12, 9.7, -146, 146, 2.2, 1.35, white, 6, 0.75)
  disc(c, 0, 0, 5.7, fade(c, 0, -6, 0, 12, white, '#758190', '#e8eef1'))
  disc(c, 0, 0, 5, '#18191d')
  c.rotate(angle * rad)
  rect(c, -2.45, -5.9, 4.9, 11.8, bright ? color : '#606369')
  rect(c, -0.82, -6.4, 1.64, 5.1, bright ? black : white)
  c.restore()
}
function barrel(c: C, x: number, y: number, color: string) {
  rect(c, x - 3, y - 6, 6, 12, black)
  for (let i = 0; i < 5; i++) rect(c, x - 2, y - 5 + i * 2.25, 4, 1.2, i === 2 ? color : '#abb8c2')
}

function grip(c: C, style: Livery, right: boolean) {
  const leather = fade(c, 38, 0, 27, 0, '#0a0c11', '#383f47', '#1d2024', '#090b0e')
  shape(c, rims[style].grip, leather, '#b7c4cc', 1.6)
  switch (style) {
    case 'rossa':
      shape(
        c,
        'M42 -27Q48 -34 54 -29L58 -21L49 -16L41 -20Q38 -23 42 -27ZM44 19L51 15L58 21Q54 35 42 29Q36 24 44 19Z',
        fade(c, 39, 0, 19, 0, '#980214', '#ff3940', '#e50f22', '#650813'),
      )
      stroke(c, 'M44 -28Q51 -33 55 -26', yellow, 2.25)
      stroke(c, 'M58 -16Q60 -2 57 13', '#ffffff4d', 1.1)
      key(c, 35, -21, right ? yellow : '#00cc82')
      key(c, 30, -12, right ? '#60bdff' : red)
      key(c, 30, -2, white, 2.8)
      barrel(c, 31, 9, yellow)
      break
    case 'papaya':
      shape(
        c,
        'M39 -23L45 -29H54L58 -24L61 -15L52 -19L47 -13L39 -17ZM49 8L64 2L62 21L57 27L48 25L44 20Z',
        fade(c, 39, 0, 25, 0, '#ee5b00', '#ff9a24', '#ff7300', '#b93700'),
      )
      stroke(c, 'M59 -13L61 -1L49 4', orange, 1.8)
      stroke(c, 'M45 19L50 17L59 20', '#1f1f20', 2.5)
      stroke(c, 'M42 -23L48 -26H54', '#ffe0bb', 1.25)
      shape(c, 'M23 5L46 15L45 20L24 13Z', orange)
      key(c, 34, -18, right ? orange : '#73d7ff')
      key(c, 29, -9, right ? '#08dfbd' : '#ff4734', 2.6)
      barrel(c, 29, 2, orange)
      break
    case 'silver':
      stroke(c, 'M55 -23Q58 -11 57 4L56 14', '#60727b', 1.3)
      stroke(c, 'M57 -24Q52 -35 42 -26M56 24Q52 35 43 26', mint, 4)
      stroke(c, 'M41 -18Q47 -13 47 -7L45 6', '#050c10', 2.1)
      stroke(c, 'M31 -25L26 -20V-6', '#f5faff', 1.1)
      key(c, 36, -20, right ? red : yellow)
      key(c, 30, -10, right ? mint : '#40c5ff')
      key(c, 27, 1, right ? yellow : red)
      barrel(c, 30, 13, white)
      break
    case 'charge':
      stroke(c, 'M42 -24Q56 -37 59 -15', gold, 5)
      stroke(c, 'M41 -19Q50 -20 52 -9', red, 3.4)
      stroke(c, 'M42 24Q55 34 58 14', red, 5.2)
      stroke(c, 'M47 21L53 23', gold, 2.6)
      stroke(c, 'M60 -9L59 8', '#808d9d', 1.1)
      shape(c, 'M39 -28L27 -26L23 -18L21 2L25 -8Z', red)
      key(c, 34, -18, right ? '#46bdff' : red, 3.55)
      key(c, 29, -9, right ? gold : white, 3)
      key(c, 30, 1, right ? red : '#49ee9a', 3.1)
      key(c, 33, 11, right ? white : gold, 2.5)
      barrel(c, 30, 22, gold)
  }
}

function face(c: C, style: Livery) {
  const edge = fade(c, 0, -33, 0, 66, '#f1f6ff', '#5d6a76', '#1b232c', '#7d8993', '#d3d8dd')
  const body =
    style === 'charge'
      ? fade(c, 0, -32, 0, 68, '#273767', '#0d1835', '#090e23', '#1d2b4a')
      : fade(c, 0, -33, 0, 66, '#34393e', '#131619', '#202429', '#0a0d12')
  shape(c, rims[style].frame, body, edge, 1.65)
  c.save()
  c.clip(new Path2D(rims[style].frame))
  for (let x = -90; x < 90; x += 4) stroke(c, 'M' + x + ' 36l72 -72', '#ffffff14', 1.15)
  c.restore()
  for (const side of [1, -1]) {
    c.save()
    c.scale(side, 1)
    grip(c, style, side > 0)
    c.restore()
  }
  switch (style) {
    case 'rossa':
      shape(c, 'M-24 -27H24V6H-24Z', black)
      rect(c, -21, -24, 42, 21, yellow)
      tricolor(c, -20, -1, 40, 2.8)
      dial(c, -21, 18, 8.5, white, -65)
      dial(c, 21, 18, 8.5, white, 55)
      dial(c, 0, 20.5, 12, yellow, 35, true)
      key(c, -10, 8, red, 2)
      key(c, 10, 8, red, 2)
      break
    case 'papaya':
      shape(c, 'M-26 -25H26L22 6H-22Z', black, '#666c6f', 0.7)
      shape(c, 'M-22 -22H-15L-19 -9ZM22 -22H15L19 -9Z', orange)
      dial(c, -12, 18, 10, orange, -32, true)
      dial(c, 12, 18, 10, '#64d5f8', 32)
      key(c, 0, 9, white, 2.2)
      shape(c, 'M-5 27H5L0 31Z', orange)
      break
    case 'silver':
      rect(c, -23, -28, 46, 34, black)
      rect(c, -21, -25, 42, 28, fade(c, 0, -25, 0, 28, '#15303a', '#03181c'))
      rect(c, -19, -23, 38, 1.8, mint)
      for (let i = -1; i <= 1; i++)
        dial(c, 19 * i, i ? 15 : 20, 8.5, [mint, white, '#48bfff'][i + 1], -36 + 48 * i)
      break
    case 'charge':
      rect(c, -22, -27, 44, 32, black)
      rect(c, -19, 0, 38, 1.6, red)
      dial(c, 0, 20, 12, red, -16, true)
      dial(c, -18.5, 13.5, 7.9, gold, -34)
      dial(c, 18.5, 13.5, 7.9, '#539eff', 48)
  }
}

// 盘体按最高导出分辨率预绘一次。不要在这里缓存随帧变化的仪表或字体。
const cache = new Map<Livery, HTMLCanvasElement>()
function rim(style: Livery) {
  const hit = cache.get(style)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 408
  canvas.height = 240
  const c = canvas.getContext('2d')!
  c.setTransform(3, 0, 0, 3, 204, 120)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  face(c, style)
  cache.set(style, canvas)
  return canvas
}
const lampColors = {
  rossa: ['#46f197', yellow, red],
  papaya: [orange, '#ffedd0', '#7fd4ff'],
  silver: [mint, '#ffea80', red],
  charge: ['#38beff', gold, red],
}
function display(c: C, style: Livery, speed: string, fraction: number) {
  const { leds, step } = rims[style]
  const lit = Math.round(leds * fraction)
  for (let i = 0; i < leds; i++) {
    const x = (i - (leds - 1) / 2) * step
    const color = i < lit ? lampColors[style][i < leds * 0.4 ? 0 : i < leds * 0.63 ? 1 : 2] : '#475061'
    if (style === 'papaya') rect(c, x - 1.4, -30, 2.8, 3.4, color)
    else disc(c, x, -31, 1.43, color)
  }
  switch (style) {
    case 'rossa':
      label(c, speed, 0, -6, 22, 38, black, narrow, -5)
      break
    case 'papaya':
      label(c, speed, 0, -3, 22, 32, white, narrow, -7)
      for (let i = 0; i < 9; i++)
        rect(c, -17 + i * 4, 0, 3, 2, i < Math.round(9 * fraction) ? orange : '#37434a')
      break
    case 'silver':
      label(c, speed, 0, -2, 24, 24, white, narrow, -3)
      for (const x of [-19, 14]) {
        rect(c, x, -17, 5, 13, '#184340')
        rect(c, x, -4 - 13 * fraction, 5, 13 * fraction, mint)
      }
      break
    case 'charge':
      label(c, speed, 0, -3, 22, 36, gold, heavy, -6)
  }
}
export function formulaWheel(
  c: C,
  style: Livery,
  x: number,
  y: number,
  angle: number | null,
  speed: string,
  fraction: number,
) {
  c.save()
  c.translate(x, y)
  if (style === 'silver') {
    arc(c, 72, -58, 58, '#ffffff65', 1.6)
    ticks(c, 8, 77, -56, 56, 7, 3.5, '#fcffffb5', 4)
    if (angle !== null) {
      const guide = Math.max(-58, Math.min(58, angle))
      arc(c, 72, 0, guide, mint, 3.2)
      disc(c, 72 * Math.sin(guide * rad), -72 * Math.cos(guide * rad), 3.7, mint)
    }
  }
  c.save()
  if (angle == null) c.globalAlpha *= 0.45
  if (style === 'silver') c.translate(0, -4)
  c.rotate((angle ?? 0) * rad)
  const { scale } = rims[style]
  c.scale(scale, scale)
  c.imageSmoothingQuality = 'high'
  c.drawImage(rim(style), -68, -40, 136, 80)
  display(c, style, speed, fraction)
  c.restore()
  const d = Math.round(angle ?? 0)
  const reading = angle == null ? '—' : (d < 0 ? 'L ' : d > 0 ? 'R ' : '') + Math.abs(d) + '°'
  label(c, reading, 0, 77, 24, 100)
  c.restore()
}
