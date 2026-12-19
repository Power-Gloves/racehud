import type { Track } from '../tracks/coordinates'
import type { Look } from './Appearance'
import type { ReplayPath } from './replay'

export function createMovieMap(ctx: CanvasRenderingContext2D, track: Track, looks: Look[]) {
  const { width, height } = ctx.canvas
  const unit = Math.min(width, height) / 900
  const points = track.sections
  const xs = points.map(p => p.x), zs = points.map(p => p.y)
  const left = Math.min(...xs), far = Math.min(...zs)
  const dx = Math.max(...xs) - left, dz = Math.max(...zs) - far
  const scale = Math.min((width < height ? 244 : 258) / dx, 206 / dz)
  const w = dx * scale + 68, h = dz * scale + 62
  const x = (v: number) => 34 + (v - left) * scale
  const y = (v: number) => 40 + (v - far) * scale
  const plate = document.createElement('canvas')
  plate.width = Math.ceil(w * unit)
  plate.height = Math.ceil(h * unit)
  const c = plate.getContext('2d')!
  c.scale(unit, unit)
  c.fillStyle = '#0b101ad1'
  c.beginPath()
  c.roundRect(0, 0, w, h, 20)
  c.fill()
  c.lineJoin = 'round'
  c.beginPath()
  for (const p of points) c.lineTo(x(p.x), y(p.y))
  c.closePath()
  c.strokeStyle = '#e1e9f4'
  c.lineWidth = 7
  c.stroke()
  c.strokeStyle = '#384252'
  c.lineWidth = 3
  c.stroke()
  const [start, next] = points
  c.translate(x(start.x), y(start.y))
  c.rotate(Math.atan2(next.y - start.y, next.x - start.x))
  c.fillStyle = '#ff6358'
  c.fillRect(-2, -10, 4, 20)

  return (frames: { path: ReplayPath; time: number }[], gap: number, distance: boolean, phase?: string) => {
    ctx.save()
    ctx.scale(unit, unit)
    ctx.translate(36, 36)
    ctx.drawImage(plate, 0, 0, w, h)
    const dots = frames.map(({ path, time }) => {
      const p = path(time)?.at(time)
      return p && { x: x(p.x), y: y(p.z) }
    })
    const [a, b] = dots
    // 保留精确锚点。近距时让两个字母向左右分开，用引线连接真实位置。
    const gapPx = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity
    const close = a && b && gapPx < 32
    dots.forEach((p, i) => {
      if (!p) return
      const px = close ? (a.x + b.x) / 2 + (i ? 17 : -17) : p.x
      const py = close ? (a.y + b.y) / 2 - 19 : p.y
      ctx.strokeStyle = looks[i].color
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(px, py)
      ctx.stroke()
      ctx.fillStyle = looks[i].color
      ctx.beginPath()
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(px, py, 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      ctx.fillStyle = '#10131a'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.font = '800 18px system-ui'
      ctx.fillText(i ? 'B' : 'A', px, py)
    })
    // 距离同步时两路时间不同，不能把位置匹配误报为比赛领先。
    const tied = Math.abs(gap) < 0.05
    const label = phase ?? (distance ? '距离同步' : tied ? '并排' :
      (gap > 0 ? 'A' : 'B') + ' 领先 ' + Math.abs(gap).toFixed(1) + ' m')
    ctx.fillStyle = '#0b101ae6'
    ctx.beginPath()
    ctx.roundRect(0, h + 7, w, 41, 12)
    ctx.fill()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = phase || distance || tied ? '#ffffff' : looks[gap > 0 ? 0 : 1].color
    ctx.font = 'bold 23px system-ui, sans-serif'
    ctx.fillText(label, w / 2, h + 27, w - 15)
    ctx.restore()
  }
}
