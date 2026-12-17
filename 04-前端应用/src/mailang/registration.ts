import { pixel, road } from '../tracks/mailang'
import type { Sample } from '../types'

// 航拍坐标中的等间隔断面，沿法向比较各圈，避免把圈速差当成位置差。
const sections = road.map(([x, y], i) => {
  const a = road[(i + road.length - 1) % road.length],
    b = road[(i + 1) % road.length]
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = Math.hypot(dx, dy)
  return { x, y, nx: dy / len, ny: -dx / len }
})
function crossings(samples: Sample[]) {
  const pts = samples.map(pixel)
  return sections.map(({ x, y, nx, ny }) => {
    let best = Infinity
    for (let j = 1; j < pts.length; j++) {
      const [ax, ay] = pts[j - 1],
        [bx, by] = pts[j]
      if (
        Math.abs(ax - x) > 180 ||
        Math.abs(ay - y) > 180 ||
        samples[j].t - samples[j - 1].t > 500
      )
        continue
      const u = (ay - y) * nx - (ax - x) * ny,
        v = (by - y) * nx - (bx - x) * ny
      if (u > 0 || v <= 0) continue
      const f = -u / (v - u),
        offset =
          ((ax - x + f * (bx - ax)) * nx + (ay - y + f * (by - ay)) * ny) / 15
      if (Math.abs(offset) < Math.min(8, Math.abs(best))) best = offset
    }
    return best
  })
}
const median = (values: number[]) => {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b)
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
}
// 只拟合每圈一个平移向量。弯道超车、压肩等局部差异通过 Huber 权重降权。
export function registerLaps(laps: { samples: Sample[] }[]) {
  const result = new Map<Sample[], { x: number; y: number }>()
  if (laps.length < 5) return result
  const rows = laps.map((l) => crossings(l.samples))
  const complete = rows.filter(
    (row) => row.filter(Number.isFinite).length >= sections.length * 0.85,
  )
  if (complete.length < 5) return result
  const ref = sections.map((_, i) => {
    const data = complete.map((row) => row[i]).filter(Number.isFinite)
    return data.length >= 5 ? median(data) : NaN
  })
  rows.forEach((row, j) => {
    const d = row.map((a, i) => a - ref[i])
    if (d.filter(Number.isFinite).length < sections.length * 0.85) return
    let x = 0,
      y = 0
    for (let k = 0; k < 10; k++) {
      let a = 0,
        b = 0,
        c = 0,
        h = 0,
        g = 0
      sections.forEach(({ nx, ny }, i) => {
        if (!Number.isFinite(d[i])) return
        const w = 1 / Math.max(0.25, Math.abs(nx * x + ny * y - d[i]))
        a += w * nx * nx
        b += w * nx * ny
        c += w * ny * ny
        h += w * nx * d[i]
        g += w * ny * d[i]
      })
      const det = a * c - b * b
      if (det < 1e-6) return
      x = (h * c - g * b) / det
      y = (g * a - h * b) / det
    }
    const residual = d.map((v, i) =>
      Math.abs(v - x * sections[i].nx - y * sections[i].ny),
    )
    if (Math.hypot(x, y) > 2.5 || median(residual) >= median(d.map(Math.abs)))
      return
    result.set(laps[j].samples, { x, y })
  })
  return result
}
