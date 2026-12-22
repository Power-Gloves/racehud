import type { LapSample } from './autoLap'

// 里程按实际经纬度计算，设备距离可能每圈归零。
export function gatePath(samples: LapSample[]) {
  const origin = samples[0]
  const scale = Math.PI * 6371000 / 180
  const east = scale * Math.cos(origin.lat * Math.PI / 180)
  const point = (p: { lat: number; lng: number }) => ({
    x: (p.lng - origin.lng) * east, y: (origin.lat - p.lat) * scale,
  })
  const points = samples.map(point)
  const metres = new Float64Array(points.length)
  let left = 0, right = 0, top = 0, bottom = 0
  for (const [i, p] of points.entries()) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
    if (i) metres[i] = metres[i - 1] + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y)
  }
  const last = points.length - 1
  const atDistance = (m: number) => index(m, i => metres[i])
  function pointAtDistance(m: number) {
    const i = atDistance(m)
    const start = Math.floor(i)
    const a = points[start], b = points[Math.min(start + 1, last)]
    return { x: a.x + (i - start) * (b.x - a.x), y: a.y + (i - start) * (b.y - a.y) }
  }
  function index(value: number, get: (i: number) => number) {
    let lo = 0, hi = last
    if (value <= get(lo)) return lo
    if (value >= get(hi)) return hi
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1
      if (get(mid) < value) lo = mid
      else hi = mid
    }
    return lo + (value - get(lo)) / (get(hi) - get(lo))
  }
  function nearest(x: number, y: number) {
    let best = Infinity, ref = 0
    for (let i = 1; i <= last; i++) {
      const a = points[i - 1], b = points[i]
      const dx = b.x - a.x, dy = b.y - a.y
      const u = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      const error = (x - a.x - u * dx) ** 2 + (y - a.y - u * dy) ** 2
      if (error < best) { best = error; ref = i - 1 + u }
    }
    return ref
  }
  return {
    point, nearest, last, length: metres[last],
    atTime: (t: number) => index(t, i => samples[i].t),
    atDistance, pointAtDistance,
    distance: (i: number) => {
      const a = Math.floor(i)
      return metres[a] + (i - a) * (metres[Math.min(last, a + 1)] - metres[a])
    },
    path: points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(''),
    width: Math.max(60, right - left + 40),
    height: Math.max(60, bottom - top + 40),
    x: (left + right) / 2, y: (top + bottom) / 2,
  }
}
