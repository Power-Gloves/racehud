import type { LapInfo, Sample } from '../types'
import type { Point } from '../tracks/coordinates'
import type { Layout } from '../tracks/sessions'
import { supermali, maliKerb } from '../tracks/supermali'
import { chiyuan } from '../tracks/chiyuan'
import { gapMs, locate, type Translation } from '../tracks/position'
import { shoulders } from './chiyuan'

// 仅已标注路肩的布局。多个完整圈在不同位置同时偏向同一方向时，估算一个场次平移。
// 不改原始采样和圈时。仅一个路段出界不能触发校正。
type Fit = {
  base: Translation
  laps: Map<number, { start: number; end: number; shift: Translation }>
}
const caches = new Map(
  [...chiyuan, supermali].map((track) => [
    track,
    new WeakMap<Sample[], Fit | undefined>(),
  ]),
)
export function sessionTranslation(
  samples: Sample[],
  layout: Layout,
  lap?: LapInfo,
) {
  if (
    layout.track !== chiyuan[1] &&
    layout.track !== chiyuan[3] &&
    layout.track !== supermali
  )
    return
  const cache = caches.get(layout.track)!
  if (!cache.has(samples)) cache.set(samples, estimate(samples, layout))
  const fit = cache.get(samples)
  const local = lap && fit?.laps.get(lap.lapNum)
  // 自定义计时线重新分圈后，圈号可能重复使用。只给原始设备圈应用整圈平移。
  if (
    local &&
    Math.abs(local.start - lap.startT) < 500 &&
    Math.abs(local.end - lap.endT) < 500
  )
    return local.shift
  return fit?.base
}
const bins = 160
function median(a: number[]) {
  if (!a.length) return NaN
  a.sort((x, y) => x - y)
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
}

// 边界拟合提供候选平移。沿程等距比较所有有效路段，避免只根据一个压路肩的弯决定。
function consistent(
  delta: Point,
  line: number[],
  reference: number[],
  normals: Point[],
) {
  const distance = Math.hypot(delta.x, delta.y)
  if (distance < 0.6 || distance > 1.8) return false
  const before: number[] = [],
    after: number[] = []
  let improved = 0
  for (let q = 0; q < 4; q++) {
    const start = before.length
    for (let i = (q * bins) / 4; i < ((q + 1) * bins) / 4; i++) {
      const d = line[i] - reference[i]
      if (!Number.isFinite(d)) continue
      const n = normals[i]
      before.push(Math.abs(d))
      after.push(Math.abs(d + n.x * delta.x + n.y * delta.y))
    }
    if (before.length - start < bins / 5) return false
    if (median(after.slice(start)) < median(before.slice(start)) - 0.05)
      improved++
  }
  return improved >= 3 && median(after) < 0.75 * median(before)
}
type Trace = {
  shift: Point
  line: number[]
  times: number[]
  lap: Sample[]
  number: number
}

// 拟合整圈共用的二维平移和速度，禁止按弯道或单点拉动轨迹。
// 行向量为 [法向 x, 法向 y, x * 归一时间, y * 归一时间]。
type Row = { a: number[]; d: number; quarter: number }
function residual(row: Row, p: number[]) {
  return row.a.reduce((v, a, i) => v + a * p[i], row.d)
}
function solve(rows: Row[], linear: boolean) {
  const p = [0, 0, 0, 0]
  const size = linear ? 4 : 2
  for (let pass = 0; pass < 8; pass++) {
    const gram = Array.from({ length: size }, () => new Float64Array(size + 1))
    for (const row of rows) {
      const weight = 1 / Math.hypot(1, residual(row, p) / 0.65)
      for (let i = 0; i < size; i++) {
        const w = row.a[i] * weight
        for (let j = 0; j < size; j++) gram[i][j] += w * row.a[j]
        gram[i][size] -= w * row.d
      }
    }
    // 正则化保证正定，优先选取较小的漂移速度。
    for (let i = 0; i < size; i++) {
      gram[i][i] += rows.length * (i < 2 ? 0.01 : 0.04)
      for (let j = i + 1; j < size; j++) {
        const f = gram[j][i] / gram[i][i]
        for (let k = i; k <= size; k++) gram[j][k] -= f * gram[i][k]
      }
    }
    for (let i = size - 1; i >= 0; i--) {
      let v = gram[i][size]
      for (let j = i + 1; j < size; j++) v -= gram[i][j] * p[j]
      p[i] = v / gram[i][i]
    }
  }
  return p
}

function drift(
  trace: Trace,
  traces: Trace[],
  normals: Point[],
  base: Point,
): Translation | undefined {
  const { lap, line, times, shift } = trace
  const start = lap[0].t,
    span = lap[lap.length - 1].t - start
  if (
    span <= 0 ||
    lap.some((p, i) => i && (p.t <= lap[i - 1].t || p.t - lap[i - 1].t > gapMs))
  )
    return
  const phase = (t: number) =>
    2 * Math.min(1, Math.max(0, (t - start) / span)) - 1
  const rows: Row[] = []
  for (let i = 0; i < bins; i++) {
    const peers = traces
      .filter((t) => t !== trace)
      .map((t) => t.line[i])
      .filter(Number.isFinite)
    if (peers.length < 4 || !Number.isFinite(line[i])) continue
    const { x, y } = normals[i],
      u = phase(times[i])
    rows.push({
      a: [x, y, x * u, y * u],
      d: line[i] - median(peers),
      quarter: Math.floor((i * 4) / bins),
    })
  }
  const error = (set: Row[], p?: number[]) =>
    median(set.map((r) => Math.abs(p ? residual(r, p) : r.d)))
  const before = error(rows)
  if (rows.length < bins * 0.9 || before < 0.7) return
  const p = solve(rows, true),
    after = error(rows, p)
  const fixed = [shift.x - base.x, shift.y - base.y, 0, 0]
  const bestConstant = Math.min(
    error(rows, fixed),
    error(rows, solve(rows, false)),
  )
  if (after > before * 0.75 || after + 0.1 > bestConstant) return
  // 中点与独立边界估计要相符。限制两端幅度、变化率，避免校正不同的驾驶策略。
  if (
    Math.hypot(base.x + p[0] - shift.x, base.y + p[1] - shift.y) > 0.75 ||
    (Math.hypot(p[2], p[3]) * 2000) / span > 0.05 ||
    [-1, 1].some((u) => Math.hypot(p[0] + p[2] * u, p[1] + p[3] * u) > 2)
  )
    return
  let supported = 0
  for (let q = 0; q < 4; q++) {
    const held = rows.filter((r) => r.quarter === q)
    if (held.length < bins / 5) return
    const predicted = solve(
      rows.filter((r) => r.quarter !== q),
      true,
    )
    if (error(held, predicted) + 0.05 < error(held)) supported++
  }
  if (supported < 3) return
  const x = base.x + p[0],
    y = base.y + p[1]
  return {
    x,
    y,
    at: (t) => ({ x: x + p[2] * phase(t), y: y + p[3] * phase(t) }),
  }
}

// 对半圈只拟合一个地图坐标系平移。每次去掉 1/4 的路段重新拟合，
// 再看未参与拟合的路段能否独立支持该偏移，避免把某个弯的走线当成漂移。
function offsetIfSupported(rows: Row[]) {
  const groups = [0, 1, 2, 3].map((q) => rows.filter((r) => r.quarter === q))
  if (groups.some((group) => group.length < bins / 10)) return
  const p = solve(rows, false)
  const distance = Math.hypot(p[0], p[1])
  if (distance < 0.3 || distance > 1.2) return
  const gain = (set: Row[], v: number[]) =>
    set.reduce(
      (sum, r) => sum + Math.hypot(0.5, r.d) - Math.hypot(0.5, residual(r, v)),
      0,
    ) / set.length
  if (gain(rows, p) < 0.06) return
  const votes = groups.filter((held, q) => {
    const predicted = solve(
      rows.filter((r) => r.quarter !== q),
      false,
    )
    return gain(held, predicted) > 0.02
  })
  if (votes.length >= 3) return { x: p[0], y: p[1] }
}

function refineTranslations(traces: Trace[], normals: Point[], fit: Fit) {
  // 冻结首轮结果，避免后处理的圈受遍历顺序影响。
  const offsets = traces.map((t) => fit.laps.get(t.number)?.shift ?? fit.base)
  const lines = traces.map(({ line }, j) =>
    line.map(
      (d, i) => d + normals[i].x * offsets[j].x + normals[i].y * offsets[j].y,
    ),
  )
  traces.forEach(({ lap, number, times }, j) => {
    const start = lap[0].t,
      end = lap[lap.length - 1].t
    const span = end - start
    if (span <= 0 || lap.some((s, i) => i && s.t <= lap[i - 1].t)) return
    // 等距离划分验证段，避免慢弯被重复计权。以实际过线位置作为分段起点。
    const firstBin = times.indexOf(Math.min(...times.filter(Number.isFinite)))
    if (firstBin < 0) return
    const halves: Row[][] = [[], []]
    lines[j].forEach((d, i) => {
      if (!Number.isFinite(d)) return
      const peers = lines
        .map((line, k) => (k === j ? NaN : line[i]))
        .filter(Number.isFinite)
      if (peers.length < 4) return
      const { x, y } = normals[i]
      const sector = Math.floor((((i - firstBin + bins) % bins) * 8) / bins)
      halves[sector < 4 ? 0 : 1].push({
        a: [x, y],
        d: d - median(peers),
        quarter: sector % 4,
      })
    })
    const [first, last] = halves.map(offsetIfSupported)
    if (!first && !last) return
    const a = first ?? { x: 0, y: 0 },
      b = last ?? { x: 0, y: 0 }
    // 中间半圈平滑衔接，两端恒定。最大变化率限制为 6 cm/s。
    if ((Math.hypot(a.x - b.x, a.y - b.y) * 3000) / span > 0.06) return
    const at = (t: number) => {
      const u = Math.min(1, Math.max(0, (2 * (t - start)) / span - 0.5))
      const w = u * u * (3 - 2 * u)
      return {
        x: offsets[j].x + a.x + w * (b.x - a.x),
        y: offsets[j].y + a.y + w * (b.y - a.y),
      }
    }
    fit.laps.set(number, { start, end, shift: { ...at(start + span / 2), at } })
  })
}

function stableTranslation(traces: Trace[], normals: Point[]): Fit | undefined {
  const consensus = (group: Trace[]) => {
    const x = median(group.map((t) => t.shift.x))
    const y = median(group.map((t) => t.shift.y))
    const agrees = (t: Trace) => Math.hypot(t.shift.x - x, t.shift.y - y) < 0.85
    if (group.filter(agrees).length <= group.length / 2) return
    return { x, y }
  }
  const base = consensus(traces) ?? { x: 0, y: 0 }
  const laps: Fit['laps'] = new Map()
  if (traces.length >= 5) {
    traces.forEach(({ lap, shift, number }, i) => {
      const group = traces.slice(Math.max(0, i - 2), i + 3)
      const local = consensus(group)
      if (
        !local ||
        Math.hypot(local.x - shift.x, local.y - shift.y) > 0.85 ||
        Math.hypot(local.x - base.x, local.y - base.y) < 0.5
      )
        return
      laps.set(number, {
        start: lap[0].t,
        end: lap[lap.length - 1].t,
        shift: local,
      })
    })
    refineTranslations(traces, normals, { base, laps })
  }
  if (!laps.size && !base.x && !base.y) return
  return { base, laps }
}

function estimate(samples: Sample[], layout: Layout) {
  const { track, length } = layout

  const groups = new Map<number, Sample[]>()
  for (const p of samples) {
    if (!p.lapNum) continue
    if (!groups.has(p.lapNum)) groups.set(p.lapNum, [])
    groups.get(p.lapNum)!.push(p)
  }
  if (groups.size < 3) return
  const road = track.sections,
    n = road.length,
    w = track === supermali ? maliKerb : shoulders(track)
  const shifts: Trace[] = []
  const duration = (lap: Sample[]) => lap[lap.length - 1].t - lap[0].t
  const times = Array.from(groups.values(), duration).sort((a, b) => a - b)
  for (const [number, lap] of groups) {
    if (
      track === supermali &&
      lap.some((s, i) => i && s.t - lap[i - 1].t > gapMs)
    )
      continue
    if (duration(lap) > times[Math.floor(times.length / 2)] * 1.2) continue
    const { points } = locate(lap, track.frame, {
      deviceId: 'gps',
      vehicleId: 'vehicle',
    })
    const hits = layout.match(points)
    const covered = new Set<number>(),
      support = new Set<number>()
    const rows: { x: number; y: number; e: number }[] = []
    const offsets = Array.from({ length: bins }, (): number[] => [])
    const stamps = Array.from({ length: bins }, (): number[] => [])
    for (const [j, h] of hits.entries()) {
      if (!h || h.status === 'ambiguous') continue
      covered.add(Math.floor((h.s * 32) / length))
      const bin = Math.floor((h.s * bins) / length) % bins
      offsets[bin].push(h.d)
      stamps[bin].push(points[j].t)
      if (h.edge < -3 || h.edge > 3.5) continue
      const i = Math.round((h.s * n) / length) % n,
        a = road[(i + n - 1) % n],
        b = road[(i + 1) % n]
      const dx = b.x - a.x,
        dy = b.y - a.y,
        f = Math.sign(h.d) / Math.hypot(dx, dy)
      const e = h.edge + 0.55 - w(i, h.d) * 0.5
      if (e > 0.4) support.add(Math.floor((h.s * 12) / length))
      rows.push({ x: dy * f, y: -dx * f, e })
    }
    if (covered.size < 30) continue
    let x = 0,
      y = 0
    if (
      [...support].some((a) =>
        [...support].some((b) => Math.abs(a - b) >= 2 && Math.abs(a - b) <= 10),
      )
    ) {
      // 仅惩罚越过容差的点。正则项限制无观测方向，残差封顶避免冲出赛道主导结果。
      const cost = (u: number, v: number) => {
        let sum = points.length * 0.002 * (u * u + v * v)
        for (const r of rows)
          sum += Math.min(3, Math.max(0, r.e + u * r.x + v * r.y)) ** 2
        return sum
      }
      let best = cost(0, 0)
      const initial = best
      const limit = track === supermali ? 17 : 12
      for (let i = -limit; i <= limit; i++)
        for (let j = -limit; j <= limit; j++) {
          if (i * i + j * j > limit * (limit + 1)) continue
          const value = cost(i / 5, j / 5)
          if (value < best) {
            best = value
            x = i / 5
            y = j / 5
          }
        }
      if (best > initial * 0.5) {
        x = 0
        y = 0
      }
    }
    shifts.push({
      shift: { x, y },
      lap,
      number,
      line: offsets.map(median),
      times: stamps.map(median),
    })
  }
  if (shifts.length < 3) return
  const normals = Array.from({ length: bins }, (_, i) => {
    const index = Math.round(((i + 0.5) * n) / bins)
    const a = road[(index + n - 1) % n],
      b = road[(index + 1) % n]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: (b.y - a.y) / len, y: (a.x - b.x) / len }
  })
  if (track === supermali) {
    // 场次中途定位基准可能变化。仅在相邻完整圈提供一致证据时采用局部平移。
    // 单圈和双车按原始圈号查表。连续比赛仅取 base，防止跨圈跳变。
    return stableTranslation(shifts, normals)
  }
  const x = median(shifts.map((p) => p.shift.x)),
    y = median(shifts.map((p) => p.shift.y))
  if (
    Math.hypot(x, y) < 0.5 ||
    shifts.filter(({ shift: p }) => Math.hypot(p.x - x, p.y - y) < 1).length <=
      shifts.length / 2
  )
    return
  const fit: Fit = { base: { x, y }, laps: new Map() }
  if (shifts.length < 5) return fit
  const reference = Array.from({ length: bins }, (_, i) => {
    const values = shifts.map((p) => p.line[i]).filter(Number.isFinite)
    return values.length >= 4 ? median(values) : NaN
  })
  for (const trace of shifts) {
    const { shift, lap, line, number } = trace
    if (!shift.x && !shift.y) continue
    const fixed = consistent(
      { x: shift.x - x, y: shift.y - y },
      line,
      reference,
      normals,
    )
    const correction =
      drift(trace, shifts, normals, fit.base) ?? (fixed ? shift : undefined)
    if (correction)
      fit.laps.set(number, {
        start: lap[0].t,
        end: lap[lap.length - 1].t,
        shift: correction,
      })
  }
  return fit
}
