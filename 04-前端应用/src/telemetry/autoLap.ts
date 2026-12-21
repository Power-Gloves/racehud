/**
 * GPS 轨迹自动分圈（用于无圈号的数据源，如 GoPro）
 *
 * 算法（已用真实 GoPro 数据验证，10 圈圈时 44.1~46.4s 高度一致）：
 *   1. 经纬度 → 米制局部坐标
 *   2. 选起跑线参考点（默认自动；可由用户用"沿轨迹位置 0~1"覆盖）
 *   3. 过线检测：车的移动段与"过参考点、垂直于行进方向的检测线"做线段相交，
 *      要求同向 + 防抖间隔
 *   4. 相邻过线时刻之差 = 圈时
 *
 * 输出：给每个 sample 标注 lapNum + lapTimeInLap，与 DLAP 字段语义一致；
 *      额外返回终点线两端经纬度坐标，供 MiniMap 可视化。
 */

export interface LapSample {
  t: number       // 绝对 ms
  lat: number
  lng: number
  speed: number   // km/h
  lapNum?: number
  lapTimeInLap?: number
  bestCompare?: number  // 实时与最佳圈相同位置的秒差（< 0 = 快，> 0 = 慢）
}

export interface AutoLapResult {
  /** 过线时刻（绝对 ms），长度 = 圈数+1 */
  crossings: number[]
  /** 检测到的完整圈数 */
  lapCount: number
  /** 起跑线参考点在 samples 数组里的索引（手动选点可含小数） */
  refIndex: number
  /** 终点线两端的经纬度（用于 MiniMap 画线） */
  finishLine: { a: { lat: number; lng: number }; b: { lat: number; lng: number } }
}

export interface AutoLapOptions {
  /** 设备圈号变化点，用于显示原始起跑线。 */
  fileLine?: AutoLapResult["finishLine"]
  referenceIndex?: number
  /** 起跑线沿轨迹的相对位置 0~1。null/undefined = 自动选 */
  trackPosition?: number | null
  /** 检测线半宽（米），默认 15 */
  halfWidth?: number
}

/**
 * 自动分圈：原地给 samples 写入 lapNum / lapTimeInLap。
 */
export function autoDetectLaps<T extends LapSample>(
  samples: T[],
  opts: AutoLapOptions = {},
): AutoLapResult {
  const result = detectGate(samples, opts)
  const { crossings } = result
  if (samples.length < 50) return result
  let next = 0
  for (const s of samples) {
    while (next < crossings.length && s.t >= crossings[next]) next++
    s.lapNum = crossings.length < 2 ? 0 : next
    s.lapTimeInLap = crossings.length < 2 ? 0 : Math.max(0, s.t - (next ? crossings[next - 1] : samples[0].t))
  }
  return result
}

/** 预览时仅检测过线，不复制或改写整场样本。 */
export function detectGate(samples: readonly LapSample[], opts: AutoLapOptions = {}): AutoLapResult {
  const n = samples.length
  const W = opts.halfWidth ?? 15
  const empty: AutoLapResult = {
    crossings: [], lapCount: 0, refIndex: 0,
    finishLine: { a: { lat: 0, lng: 0 }, b: { lat: 0, lng: 0 } },
  }
  if (n < 50) return empty

  // 1. 米制局部坐标
  const R = 6371000, toR = Math.PI / 180
  const lat0 = samples[0].lat
  const lng0 = samples[0].lng
  const mPerLat = R * toR
  const mPerLng = R * toR * Math.cos(lat0 * toR)
  const xs = new Float64Array(n)
  const ys = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    xs[i] = (samples[i].lng - lng0) * mPerLng
    ys[i] = (samples[i].lat - lat0) * mPerLat
  }

  // 2. 选起跑线参考点
  let refIdx: number
  if (opts.referenceIndex != null) {
    refIdx = Math.max(0, Math.min(n - 1, Math.round(opts.referenceIndex)))
  } else if (opts.trackPosition != null) {
    refIdx = Math.max(0, Math.min(1, opts.trackPosition)) * (n - 1)
  } else {
    // 自动：跳过首尾 10%，找第一个高于平均速度的点
    const avgSpd = samples.reduce((s, p) => s + p.speed, 0) / n
    const skip = Math.floor(n * 0.1)
    refIdx = -1
    for (let i = skip; i < n - skip; i++) {
      if (samples[i].speed > avgSpd) { refIdx = i; break }
    }
    if (refIdx < 0) refIdx = Math.floor(n / 2)
  }

  // 参考点行进方向（用前后 3 点中心差分更稳）
  const at = (values: Float64Array, index: number) => {
    const i = Math.floor(index)
    return values[i] + (index - i) * (values[Math.min(n - 1, i + 1)] - values[i])
  }
  const a = Math.max(0, refIdx - 3)
  const b = Math.min(n - 1, refIdx + 3)
  const dx = at(xs, b) - at(xs, a)
  const dy = at(ys, b) - at(ys, a)
  const dlen = Math.hypot(dx, dy) || 1
  let dirX = dx / dlen, dirY = dy / dlen

  // 检测线两端
  const nx = -dirY, ny = dirX
  let refX = at(xs, refIdx), refY = at(ys, refIdx)
  let lineA = { x: refX + nx * W, y: refY + ny * W }
  let lineB = { x: refX - nx * W, y: refY - ny * W }

  if (opts.fileLine) {
    const point = (p: { lat: number; lng: number }) => ({ x: (p.lng - lng0) * mPerLng, y: (p.lat - lat0) * mPerLat })
    lineA = point(opts.fileLine.a)
    lineB = point(opts.fileLine.b)
    refX = (lineA.x + lineB.x) / 2
    refY = (lineA.y + lineB.y) / 2
    const length = Math.hypot(lineA.x - lineB.x, lineA.y - lineB.y)
    if (length < 0.1) return empty
    dirX = (lineA.y - lineB.y) / length
    dirY = (lineB.x - lineA.x) / length
  }
  let direction = opts.fileLine ? 0 : 1

  // 经纬度反算（线两端供 MiniMap 用）
  const finishLine = {
    a: { lat: lat0 + lineA.y / mPerLat, lng: lng0 + lineA.x / mPerLng },
    b: { lat: lat0 + lineB.y / mPerLat, lng: lng0 + lineB.x / mPerLng },
  }

  // 3. 过线检测
  const crossings: number[] = []
  let lastCrossT = -Infinity
  for (let i = 1; i < n; i++) {
    if (samples[i].t - lastCrossT < 2000) continue
    const mvx = xs[i] - xs[i - 1]
    const mvy = ys[i] - ys[i - 1]
    const mvlen = Math.hypot(mvx, mvy)
    if (mvlen < 0.000001 || samples[i].speed < 1) continue
    const dot = (mvx * dirX + mvy * dirY) / mvlen
    if ((direction ? dot * direction : Math.abs(dot)) < 0.3) continue
    const p1 = { x: xs[i - 1], y: ys[i - 1] }
    const p2 = { x: xs[i], y: ys[i] }
    if (segIntersect(p1, p2, lineA, lineB)) {
      const before = (xs[i - 1] - refX) * dirX + (ys[i - 1] - refY) * dirY
      const after = (xs[i] - refX) * dirX + (ys[i] - refY) * dirY
      const fraction = Math.max(0, Math.min(1, -before / (after - before)))
      const crossT = samples[i - 1].t + fraction * (samples[i].t - samples[i - 1].t)
      if (!direction) direction = Math.sign(dot)
      crossings.push(crossT)
      lastCrossT = crossT
    }
  }

  return { crossings, lapCount: Math.max(0, crossings.length - 1), refIndex: refIdx, finishLine }
}

// 线段相交
function ccw(a: P, b: P, c: P): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x)
}
function segIntersect(p1: P, p2: P, p3: P, p4: P): boolean {
  return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4)
}
interface P { x: number; y: number }
