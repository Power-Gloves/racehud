import { Vector3 } from 'three'

export type Smoothing = '原始' | '平滑' | '柔顺'
type Fix = { t: number; p: Vector3 }

// 时间域局部二次拟合。对称取样避免追随滤波的时间延迟，二次项保留弯道曲率。
function fit(points: Fix[], index: number, sigma: number) {
  const { p, t } = points[index]
  let first = index
  while (first > 0 && t - points[first - 1].t <= 3 * sigma) first--
  let a = 0,
    b = 0,
    c = 0,
    d = 0,
    e = 0
  const sums = [new Vector3(), new Vector3(), new Vector3()]
  for (let j = first; j < points.length; j++) {
    const u = (points[j].t - t) / sigma
    if (u > 3) break
    const w = Math.exp(-0.5 * u * u)
    a += w
    b += w * u
    c += w * u * u
    d += w * u ** 3
    e += w * u ** 4
    const delta = points[j].p.clone().sub(p)
    sums[0].addScaledVector(delta, w)
    sums[1].addScaledVector(delta, w * u)
    sums[2].addScaledVector(delta, w * u * u)
  }
  const x = c * e - d * d,
    y = c * d - b * e,
    z = b * d - c * c
  const det = a * x + b * y + c * z
  if (det < 1e-7) return p
  const shift = sums[0]
    .multiplyScalar(x)
    .addScaledVector(sums[1], y)
    .addScaledVector(sums[2], z)
    .multiplyScalar(1 / det)
  return p.clone().add(shift.clampLength(0, 0.2))
}

// 每圈仅求解一次非等间距自然三次样条。按绝对日志时间查询，回拖与实时播放一致。
export function buildPath(input: Fix[], mode: Smoothing) {
  const fixes: Fix[] = []
  for (const f of input)
    if (!fixes.length || f.t > fixes[fixes.length - 1].t) fixes.push(f)
  const n = fixes.length
  if (!n) throw Error('缺少轨迹点')
  // 断采两侧独立拟合，缺口内沿用原有线性回放。
  const segments: { from: number; at: (t: number) => Vector3 }[] = []
  let from = 0
  for (let i = 1; i <= n; i++) {
    if (i < n && fixes[i].t - fixes[i - 1].t <= 500) continue
    if (i === n && from === 0) break
    segments.push({ from, at: buildPath(fixes.slice(from, i), mode) })
    from = i
  }
  if (segments.length)
    return (t: number) => {
      let i = 0
      while (i + 1 < segments.length && t >= fixes[segments[i + 1].from].t) i++
      if (i + 1 < segments.length) {
        const next = segments[i + 1].from,
          a = fixes[next - 1],
          b = fixes[next]
        if (t > a.t) return a.p.clone().lerp(b.p, (t - a.t) / (b.t - a.t))
      }
      return segments[i].at(t)
    }
  const raw = mode === '原始'
  const pos = fixes.map(({ p }, i) =>
    raw || !i || i === n - 1 ? p : fit(fixes, i, mode === '柔顺' ? 300 : 190),
  )
  const curvature = fixes.map(() => new Vector3())
  const upper = new Float64Array(n)
  if (!raw) {
    for (let i = 1; i < n - 1; i++) {
      const h = fixes[i].t - fixes[i - 1].t,
        k = fixes[i + 1].t - fixes[i].t
      const diag = 2 * (h + k) - h * upper[i - 1]
      upper[i] = k / diag
      curvature[i]
        .subVectors(pos[i + 1], pos[i])
        .multiplyScalar(6 / k)
        .addScaledVector(pos[i].clone().sub(pos[i - 1]), -6 / h)
        .addScaledVector(curvature[i - 1], -h)
        .multiplyScalar(1 / diag)
    }
    for (let i = n - 2; i > 0; i--)
      curvature[i].addScaledVector(curvature[i + 1], -upper[i])
  }
  return (t: number) => {
    if (t <= fixes[0].t) return pos[0].clone()
    if (t >= fixes[n - 1].t) return pos[n - 1].clone()
    let l = 0,
      r = n - 1
    while (r - l > 1) {
      const m = (l + r) >> 1
      if (fixes[m].t <= t) l = m
      else r = m
    }
    const h = fixes[r].t - fixes[l].t,
      b = (t - fixes[l].t) / h,
      a = 1 - b
    const p = pos[l].clone().lerp(pos[r], b)
    if (raw) return p
    return p
      .addScaledVector(curvature[l], ((a * a * a - a) * h * h) / 6)
      .addScaledVector(curvature[r], ((b * b * b - b) * h * h) / 6)
  }
}
