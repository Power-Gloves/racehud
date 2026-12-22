import type { Point } from './coordinates'
import models from './mycarting.json'

export type Alignment = {
  id: string
  reverse: boolean
  angle: number
  x: number
  y: number
}
const N = 192
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// 以等距离重采样，避免等时间采样让慢弯主导配准。
export function uniform(path: Point[]) {
  const lengths = [0]
  for (let i = 1; i <= path.length; i++)
    lengths.push(lengths[i - 1] + distance(path[i - 1], path[i % path.length]))
  const length = lengths[path.length]
  if (!(length > 0)) return []
  let j = 0
  return Array.from({ length: N }, (_, i) => {
    const s = length * i / N
    while (lengths[j + 1] <= s) j++
    const a = path[j], b = path[(j + 1) % path.length]
    const t = (s - lengths[j]) / (lengths[j + 1] - lengths[j])
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  })
}

function center(points: Point[]) {
  const x = points.reduce((sum, p) => sum + p.x, 0) / points.length
  const y = points.reduce((sum, p) => sum + p.y, 0) / points.length
  return { x, y, points: points.map(p => ({ x: p.x - x, y: p.y - y })) }
}

// 枚举计时线相位及正反方向，求二维刚体变换。保持米制尺度，禁止镜像。
function coarse(a: ReturnType<typeof center>, b: ReturnType<typeof center>, reverse: boolean) {
  const sign = reverse ? -1 : 1
  let best = -Infinity, angle = 0
  for (let k = 0; k < N; k++) {
    let dot = 0, cross = 0
    for (let i = 0; i < N; i++) {
      const p = a.points[i], q = b.points[(k + N + sign * i) % N]
      dot += p.x * q.x + p.y * q.y
      cross += p.x * q.y - p.y * q.x
    }
    const score = Math.hypot(dot, cross)
    if (score > best) {
      best = score
      angle = Math.atan2(cross, dot)
    }
  }
  const energy = (p: number, q: Point) => p + q.x * q.x + q.y * q.y
  const rms = Math.sqrt(Math.max(0, (a.points.reduce(energy, 0) + b.points.reduce(energy, 0) - 2 * best) / N))
  const c = Math.cos(angle), s = Math.sin(angle)
  return { reverse, rms, angle, x: b.x - c * a.x + s * a.y, y: b.y - s * a.x - c * a.y }
}

function edges(route: number[][]) {
  return route.map(([x, , y, left, right], i) => {
    const [bx, , by] = route[(i + 1) % route.length]
    const length = Math.hypot(bx - x, by - y)
    return { x, y, left, right, length, u: (bx - x) / length, v: (by - y) / length }
  })
}
type Edge = ReturnType<typeof edges>[number]
function nearest(x: number, y: number, road: Edge[]) {
  let min = Infinity, index = 0, offset = 0
  for (let i = 0; i < road.length; i++) {
    const e = road[i], dx = x - e.x, dy = y - e.y
    if (dx * dx + dy * dy > 400) continue
    const h = Math.min(e.length, Math.max(0, dx * e.u + dy * e.v))
    const d = (dx - h * e.u) ** 2 + (dy - h * e.v) ** 2
    if (d < min) {
      min = d
      index = i
      offset = dx * e.v - dy * e.u
    }
  }
  return { index, offset, min }
}

// 点到路面法线的稳健最小二乘。所有圈只拟合一次全局旋转和平移。
function refine(points: Point[], road: Edge[], fit: Alignment) {
  for (let step = 0; step < 12; step++) {
    let xx = 0, xy = 0, yy = 0, xa = 0, ya = 0, aa = 0, bx = 0, by = 0, ba = 0
    const c = Math.cos(fit.angle), s = Math.sin(fit.angle)
    for (const p of points) {
      const x = c * p.x - s * p.y + fit.x, y = s * p.x + c * p.y + fit.y
      const { index, offset, min } = nearest(x, y, road)
      if (min > 144) continue
      const e = road[index], nx = e.v, ny = -e.u, na = x * ny - y * nx
      const w = 1 / Math.sqrt(1 + (offset / 3) ** 2)
      xx += w * nx * nx
      xy += w * nx * ny
      yy += w * ny * ny
      xa += w * nx * na
      ya += w * ny * na
      aa += w * na * na
      bx -= w * nx * offset
      by -= w * ny * offset
      ba -= w * na * offset
    }
    const det = xx * yy - xy * xy
    if (det < 1e-6) return false
    const dx = (yy * bx - xy * by) / det, dy = (xx * by - xy * bx) / det
    const ax = (yy * xa - xy * ya) / det, ay = (xx * ya - xy * xa) / det
    const da = (ba - dx * xa - dy * ya) / (aa - ax * xa - ay * ya)
    if (!Number.isFinite(da) || Math.abs(da) > .08) return false
    fit.angle += da
    const tx = dx - ax * da, ty = dy - ay * da
    const oldX = fit.x
    fit.x = tx + Math.cos(da) * oldX - Math.sin(da) * fit.y
    fit.y = ty + Math.sin(da) * oldX + Math.cos(da) * fit.y
    if (Math.hypot(tx, ty, da * 100) < .005) break
  }
  return true
}

function agrees(lap: Point[], road: Edge[], fit: Alignment) {
  const c = Math.cos(fit.angle), s = Math.sin(fit.angle)
  let good = 0, inside = 0
  const bins = new Set<number>()
  for (let i = 0; i < N; i++) {
    const p = lap[i], q = lap[(i + 1) % N]
    const { index, min, offset } = nearest(c * p.x - s * p.y + fit.x, s * p.x + c * p.y + fit.y, road)
    const e = road[index]
    const dx = q.x - p.x, dy = q.y - p.y
    const dot = (c * dx - s * dy) * e.u + (s * dx + c * dy) * e.v
    const width = offset > 0 ? e.left : e.right
    if (min > (width + 2) ** 2 || (fit.reverse ? -dot : dot) < 0) continue
    if (min <= width ** 2) inside++
    good++
    bins.add(Math.floor(index * 40 / road.length))
  }
  return good >= .95 * N && inside >= .78 * N && bins.size >= 38
}

export function fitVenue(laps: Point[][]): Alignment | undefined {
  if (!laps.length || laps.some(l => l.length !== N)) return
  const median = (xs: number[]) => xs.sort((x, y) => x - y)[Math.floor(xs.length / 2)]
  // 留出末段有效圈复核。只有单圈时通过更严格的形状阈值才允许试配。
  const train = laps.slice(0, Math.max(1, Math.floor(laps.length * .6)))
  const shape = center(train[0].map((_, i) => ({
    x: median(train.map(l => l[i].x)), y: median(train.map(l => l[i].y)),
  })))
  const candidates = models.flatMap(model => {
    const target = center(uniform(model.route.map(([x, , y]) => ({ x, y }))))
    return [false, true].map(reverse => ({ model, ...coarse(shape, target, reverse) }))
  }).sort((a, b) => a.rms - b.rms)
  const { model, rms, reverse, angle, x, y } = candidates[0]
  if (rms > (laps.length === 1 ? 5 : 9) || candidates[1].rms < rms * 1.5 + 3) return
  const road = edges(model.route)
  const fit = { id: model.id, reverse, angle, x, y }
  if (!refine(train.flat(), road, fit)) return
  const hits = laps.map(l => agrees(l, road, fit))
  if (hits.filter(Boolean).length < laps.length * .75) return
  if (laps.length > 1 && !hits.slice(train.length).some(Boolean)) return
  return fit
}
