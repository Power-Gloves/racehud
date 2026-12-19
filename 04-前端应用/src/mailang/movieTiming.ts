import type { Look } from './Appearance'
import type { Run } from '../tracks/sessions'
import { interpolateSampleAt } from '../telemetry/laps'

export function drawTiming(
  ctx: CanvasRenderingContext2D, pair: Run[], looks: Look[],
  frames: { time: number }[], t: number, delta: number, progress: number,
) {
  const { width, height } = ctx.canvas
  const portrait = height > width
  const scale = Math.min(width * 0.92 / 900, height * 0.135 / 130)
  ctx.save()
  ctx.translate(width / 2, height - Math.min(width, height) * 0.053)
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  const text = (v: string, x: number, y: number, px: number, color: string, weight = 600, max = 900) => {
    ctx.font = weight + ' ' + px + 'px system-ui, sans-serif'
    ctx.fillStyle = color
    ctx.fillText(v, x, y, max)
  }
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.shadowColor = '#0006'
  ctx.shadowBlur = 20 * scale
  box(-450, -130, 900, 130, 22, '#111319eb')
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#ffffff30'
  ctx.lineWidth = 1.5
  ctx.stroke()
  for (const i of [0, 1]) {
    const x = i ? 172 : -420
    const color = looks[i].color
    const { driver, item } = pair[i]
    const speed = interpolateSampleAt(item.samples, frames[i].time)?.speed
    box(x, -109, 37, 32, 8, color)
    ctx.textAlign = 'center'
    text(i ? 'B' : 'A', x + 18.5, -94, 23, '#10131a', 850)
    ctx.textAlign = 'left'
    text(driver.name, x + 49, -94, 23, '#eef1f6', 650, 106)
    ctx.textAlign = 'right'
    text('L' + item.lap.lapNum, x + 243, -94, 24, color, 750, 80)
    text(speed == null ? '—' : speed.toFixed(1), x + 157, -44, 55, '#fff', 750, 157)
    text('km/h', x + 243, -37, 23, '#bcc3d0')
    box(i ? 140 : -141, -105, 1.5, 80, 0, '#ffffff26')
  }
  ctx.textAlign = 'center'
  text(t < 0 ? '过线倒计时' : 'Δ B − A', 0, -94, 23, '#c7cbd5')
  const d = Math.round(delta * 1000) / 1000
  text(t < 0 ? (-t).toFixed(2) + ' s' : (d > 0 ? '+' : '') + d.toFixed(3) + ' s', 0, -44, 42,
    d < 0 ? '#51e8b4' : d > 0 ? '#ff7979' : '#ffffff', 750, 240)
  // 计时和整圈进度独立于秒差，避免误读成两个差值。
  const y = portrait ? -167 : -160
  ctx.textAlign = 'left'
  box(-450, y - 21, 153, 42, 12, '#111319e8')
  const cs = Math.round(Math.max(0, t) * 100)
  text(Math.floor(cs / 6000) + ':' + ((cs % 6000) / 100).toFixed(2).padStart(5, '0'), -428, y, 25, '#fff', 700, 110)
  box(-280, y - 4, 730, 8, 4, '#10131ac9')
  if (progress > 0) box(-280, y - 4, 730 * Math.min(1, progress), 8, 4, '#54acff')
  ctx.restore()
}
