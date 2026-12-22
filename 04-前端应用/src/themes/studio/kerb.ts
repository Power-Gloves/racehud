import type { Sample } from '../../types'
import { interpolateSampleAt, lowerBound } from '../../telemetry/laps'
import { gapMs } from '../../tracks/position'
import { valid } from '../../tracks/coordinates'
import { stats, trackProjection } from '../stats'
import { inertia } from '../inertia'
import { steeringAngle } from '../steering'
import type { HudFrame, Theme } from '../types'
import { condensed, design, line, rect, text, values } from './graphics'
import type { kerbCourse } from './kerbCourse'

type C = CanvasRenderingContext2D
type Course = ReturnType<typeof kerbCourse>
type Readings = ReturnType<typeof values>
const courses = new WeakMap<Sample[], Course>()
const ink = '#08152e', yellow = '#ffdf22', blue = '#2675ff', white = '#fff', gray = '#c5d6eb'
const sans = 'Bahnschrift, "Microsoft YaHei", sans-serif'
const tau = Math.PI * 2

function gradient(c: C, w: number, h: number, a: string, b: string) {
  const g = c.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, a)
  g.addColorStop(1, b)
  return g
}
function shape(c: C, path: string, color: string | CanvasGradient, edge = false) {
  const p = new Path2D(path)
  c.fillStyle = color
  c.fill(p)
  if (edge) {
    c.lineWidth = 1
    c.strokeStyle = '#ffffff38'
    c.stroke(p)
  }
}
function circle(c: C, x: number, y: number, r: number, color: string, width = 0) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  if (width) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}
function number(c: C, s: string, x: number, y: number, size: number, width: number, color = ink) {
  c.save()
  c.translate(x, y)
  c.transform(1, 0, -.14, 1, 0, 0)
  c.font = `600 ${size}px ${condensed}`
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillStyle = color
  c.fillText(s, 0, 0, width)
  c.restore()
}

interface MapStyle {
  accent: string
  right?: boolean
  turnBadge: (c: C, name: string) => void
  arrow: string
}

// 开放路线或无法定位到参考圈时，按时间回放真实轨迹，跳过 GPS 中断。
function trail(c: C, f: HudFrame, start: Sample, proj: (lat: number, lng: number) => [number, number]) {
  const { samples, playheadT, current } = f
  if (!current || playheadT <= start.t) return
  const first = lowerBound(samples, start.t), last = lowerBound(samples, playheadT)
  const step = Math.max(1, Math.ceil((last - first) / 600))
  let previous = start
  c.beginPath()
  c.moveTo(...proj(start.lat, start.lng))
  function add(p: Sample) {
    if (valid(p)) {
      const [x, y] = proj(p.lat, p.lng)
      if (!valid(previous) || p.t - previous.t > gapMs * step) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    previous = p
  }
  for (let i = first; i < last; i += step) add(samples[i])
  add(current)
  c.stroke()
}

export function drawMap(c: C, f: HudFrame, track: Sample[], style?: MapStyle) {
  const { accent, right, turnBadge } = style ?? {}
  const p = f.current
  if (!p || !valid(p) || track.length < 2) return
  const course = courses.get(track)
  const { path, proj } = course ?? trackProjection(track, 59, 60, 240, 128)
  const hit = course?.at(p)
  c.save()
  if (right) c.translate(1562, 0)
  c.lineWidth = 7.5
  c.strokeStyle = '#071931d0'
  c.stroke(path)
  c.lineWidth = 4.4
  c.strokeStyle = white
  c.stroke(path)
  const startT = f.currentLap?.startT ?? f.samples[0]?.t
  const start = interpolateSampleAt(f.samples, startT)
  if (start && valid(start)) {
    const arc = hit && course?.progress(start, hit.distance, f.playheadT - startT)
    c.save()
    c.strokeStyle = accent ?? '#318dff'
    if (!arc) trail(c, f, start, proj)
    else if (arc.run > 0) {
      c.setLineDash([arc.run, arc.length - arc.run])
      c.lineDashOffset = -arc.origin
      c.stroke(path)
    }
    c.restore()
  }
  if (f.finishLine && valid(f.finishLine.a) && valid(f.finishLine.b)) {
    const { a, b } = f.finishLine
    const [x, y] = proj(a.lat, a.lng), [u, v] = proj(b.lat, b.lng)
    const length = Math.hypot(u - x, v - y)
    if (length > 0 && (x + u) / 2 >= 45 && (x + u) / 2 <= 313 && (y + v) / 2 >= 45 && (y + v) / 2 <= 203) {
      c.save()
      c.translate((x + u) / 2, (y + v) / 2)
      c.rotate(Math.atan2(v - y, u - x))
      rect(c, -9, -3.5, 18, 7, ink)
      rect(c, -8, -2, 16, 4, accent ?? yellow)
      c.restore()
    }
  }
  const [x, y] = proj(p.lat, p.lng)
  if (x >= 45 && x <= 313 && y >= 45 && y <= 203) {
    circle(c, x, y, 12, ink)
    circle(c, x, y, 9.5, white)
    circle(c, x, y, 7, accent ?? yellow)
  }
  const part = hit?.part
  if (course && part?.name.startsWith('T')) {
    c.translate(right ? 207 : 50, course.bottom + 20)
    if (turnBadge) turnBadge(c, part.name)
    else {
      shape(c, 'M4 0H95L86 32H4Q0 32 0 28V4Q0 0 4 0Z', '#06152bda')
      shape(c, 'M95 0h6l-9 32h-6Z', yellow)
      number(c, part.name, 28, 25, 25, 46, white)
    }
    c.translate(style ? 62 : 69, 0)
    if (part.direction === '左弯') c.scale(-1, 1)
    c.strokeStyle = style?.arrow ?? yellow
    c.lineWidth = 3.3
    c.stroke(new Path2D('M-7 24V15Q-7 10-1 10H8M2 4L8 10L2 16'))
  }
  c.restore()
}

function timing(c: C, v: Readings) {
  c.save()
  c.translate(1474, 46)
  const cobalt = gradient(c, 360, 120, '#2475ff', '#0a38bb')
  shape(c, 'M26 0H391Q398 0 398 7V80H4Z', cobalt, true)
  shape(c, 'M24 0H119L97 80H2Z', gradient(c, 24, 80, '#ffe83e', '#ffcf0c'))
  shape(c, 'M12 0H19L-3 80H-10Z', cobalt)
  text(c, 'LAP', 68, 24, 17, ink, sans, 'center')
  number(c, v.lap, 57, 69, 53, 74)
  number(c, v.elapsed, 255, 60, 58, 244, white)
  shape(c, 'M155 84H398V119Q398 124 392 124H144Z', '#041326c4')
  for (let i = 0; i < 3; i++) rect(c, 176 + 8 * i, 96 + (i % 2) * 8, 8, 8, gray)
  text(c, 'BEST', 211, 112, 17, gray, sans)
  text(c, v.best, 378, 113, 23, white, sans, 'right')
  c.restore()
}

// 只读取播放头之前的六秒。当前点用插值速度，长断点不补连线。
export function recentSpeed(f: HudFrame) {
  const begin = f.playheadT - 6000
  const points: Sample[] = []
  let peak = 0
  const add = (s: Sample) => {
    if (!Number.isFinite(s.speed)) return
    peak = Math.max(peak, s.speed)
    points.push(s)
  }
  for (let i = lowerBound(f.samples, begin); i < f.samples.length && f.samples[i].t < f.playheadT; i++)
    add(f.samples[i])
  if (f.current) add(f.current)
  return { points, peak, begin }
}

function speedPanel(c: C, f: HudFrame, v: Readings, top: number) {
  c.save()
  c.translate(48, 866)
  shape(c, 'M8 0H386Q392 0 390 7L349 161Q347 168 340 168H8Q0 168 0 160V8Q0 0 8 0Z',
    gradient(c, 290, 168, '#10213ce0', '#020c1cca'), true)
  const lit = Math.round(24 * (f.current?.speed ?? 0) / top)
  c.save()
  c.translate(19, 11)
  c.transform(1, 0, -.31, 1, 0, 0)
  for (let i = 0; i < 24; i++) rect(c, i * 14.9, 0, 11, 16, i < lit ? (i % 2 ? yellow : blue) : '#35496a')
  c.restore()
  shape(c, 'M0 37H152L116 168H8Q0 168 0 160Z', gradient(c, 45, 168, '#ffe83e', '#ffcf0c'))
  shape(c, 'M151 37h7L122 168h-7Z', blue)
  number(c, v.speed, 62, 127, 110, 110)
  text(c, v.unit, 63, 154, 18, ink, sans, 'center')
  const history = recentSpeed(f)
  const { points, peak } = history
  const display = Math.round(peak * (f.unit === 'mph' ? .621371 : 1))
  text(c, '近 6 秒', 165, 68, 16, gray, sans)
  text(c, '峰值', 236, 68, 15, gray, sans)
  text(c, points.length ? String(display) : '—', 304, 68, 19, white, sans, 'right')
  text(c, v.unit.toLowerCase(), 309, 68, 14, gray, sans)
  c.setLineDash([3, 5])
  for (const y of [88, 117, 145]) line(c, 151, y, 324, y, '#abc9ef54', 1)
  c.setLineDash([])
  const fill = c.createLinearGradient(0, 84, 0, 155)
  fill.addColorStop(0, '#238cffc0')
  fill.addColorStop(1, '#134ff70a')
  speedCurve(c, f, history, top, 151, 145, 166, 57, fill, '#79c4ff', yellow)
  c.restore()
}

export function speedCurve(c: C, f: HudFrame, { points, begin }: ReturnType<typeof recentSpeed>,
  top: number, left: number, bottom: number, width: number, height: number,
  fill: CanvasGradient, stroke: string, dot: string) {
  const curve = new Path2D(), area = new Path2D()
  let x = 0, y = 0
  points.forEach((s, i) => {
    const split = !i || s.t - points[i - 1].t > gapMs
    if (i && split) area.lineTo(x, bottom + 10)
    x = left + (s.t - begin) / 6000 * width
    y = bottom - Math.min(1, Math.max(0, s.speed / top)) * height
    if (split) {
      area.moveTo(x, bottom + 10)
      curve.moveTo(x, y)
    } else curve.lineTo(x, y)
    area.lineTo(x, y)
  })
  if (points.length) {
    area.lineTo(x, bottom + 10)
    c.fillStyle = fill
    c.fill(area)
    c.strokeStyle = stroke
    c.lineWidth = 2.4
    c.stroke(curve)
    if (points[points.length - 1].t === f.playheadT) circle(c, x, y, 5.5, dot)
  }
}

function wheel(c: C, angle: number | null) {
  c.save()
  c.translate(102, 69)
  c.scale(.67, .67)
  if (angle == null) c.globalAlpha = .45
  c.rotate((angle ?? 0) * Math.PI / 180)
  circle(c, 0, 0, 65, '#8299b8', 12)
  circle(c, 0, 0, 62, '#1d3556', 14)
  circle(c, 0, 0, 54, '#8aabdb', 2)
  shape(c, 'M-62-13H62L61 8 29 11Q13 13 12 31L10 62H-10L-12 31Q-13 13-29 11L-61 8Z',
    gradient(c, 15, 62, '#e6eeff', '#7e9fcf'))
  c.strokeStyle = '#0f223f'
  c.lineWidth = 8
  c.stroke(new Path2D('M-54-2H-32M54-2H32M0 30V53'))
  circle(c, 0, 0, 24, ink)
  circle(c, 0, 0, 24, '#c1d6ed', 2)
  circle(c, 0, 0, 17, blue)
  shape(c, 'M-7-9H0L-6 9H-13ZM4-9H11L5 9H-2Z', yellow)
  c.strokeStyle = blue
  c.lineWidth = 17
  c.stroke(new Path2D('M-54-33Q-74 0-52 34M54-33Q74 0 52 34'))
  c.lineCap = 'butt'
  line(c, -9, -63, 9, -63, yellow, 18)
  c.restore()
  const d = Math.round(angle ?? 0)
  text(c, angle == null ? '—' : (d < 0 ? 'L ' : d > 0 ? 'R ' : '') + Math.abs(d) + '°',
    102, 148, 24, white, sans, 'center')
}

function loadPanel(c: C, f: HudFrame) {
  c.save()
  c.translate(1542, 866)
  shape(c, 'M50 0H323Q330 0 330 7V161Q330 168 323 168H8Q1 168 3 160L44 6Q45 0 50 0Z',
    gradient(c, 290, 168, '#10213ce0', '#020c1cca'), true)
  rect(c, 56, 0, 262, 4, blue)
  shape(c, 'M56 0H156L155 4H55Z', yellow)
  line(c, 178, 20, 178, 148, '#84b0df55', 1)
  wheel(c, steeringAngle(f))
  c.translate(254, 69)
  circle(c, 0, 0, 48, '#9cbae7', 1.3)
  circle(c, 0, 0, 24, '#718cb7', 1)
  line(c, -54, 0, 54, 0, '#99b1dab0', 1)
  line(c, 0, -54, 0, 54, '#99b1dab0', 1)
  c.save()
  for (let i = 0; i < 36; i++) {
    line(c, 0, -48, 0, i % 3 ? -45 : -43, '#a3c1e5', 1.3)
    c.rotate(tau / 36)
  }
  c.restore()
  drawInertia(c, f)
  c.restore()
}

export function drawInertia(c: C, f: HudFrame, accent?: string) {
  function ball(s: Sample) {
    const { x, y } = inertia(s.gLat, s.gLong)
    const length = Math.hypot(x, y)
    const k = 48 / Math.max(2, length)
    return { x: x * k, y: y * k, length }
  }
  const g = f.current && ball(f.current)
  if (g && Number.isFinite(g.length)) {
    c.beginPath()
    c.moveTo(g.x, g.y)
    const first = lowerBound(f.samples, f.playheadT - 450)
    for (let i = lowerBound(f.samples, f.playheadT) - 1; i >= first; i--) {
      const p = ball(f.samples[i])
      if (!Number.isFinite(p.length)) break
      c.lineTo(p.x, p.y)
    }
    c.strokeStyle = accent ?? '#3483ff'
    c.lineWidth = 3
    c.stroke()
    circle(c, g.x, g.y, 12, accent ? accent + '40' : '#ffdc2340')
    circle(c, g.x, g.y, 7.2, white)
    circle(c, g.x, g.y, 5.6, accent ?? yellow)
    text(c, g.length.toFixed(2), -10, 79, 25, white, sans, 'center')
    text(c, 'G', 21, 79, 19, accent ?? yellow, sans)
  } else text(c, '—', 0, 79, 24, gray, sans, 'center')
}

export const kerbTheme: Theme = {
  id: 'kerb',
  name: '蓝黄路肩',
  preview: { accent: yellow, bg: ink, text: white, border: blue },
  async prepare(samples) {
    const { track } = stats(samples)
    if (courses.has(track) || track.length < 3) return
    try {
      const { kerbCourse } = await import('./kerbCourse')
      courses.set(track, kerbCourse(track))
    } catch {
      // 赛道模块离线不可用时仍能显示 GPS 轨迹。
      courses.set(track, undefined)
    }
  },
  drawHud(c, f) {
    design(c, f, () => {
      const v = values(f)
      const { track, top } = stats(f.samples)
      drawMap(c, f, track)
      timing(c, v)
      speedPanel(c, f, v, top)
      loadPanel(c, f)
    })
  },
}
