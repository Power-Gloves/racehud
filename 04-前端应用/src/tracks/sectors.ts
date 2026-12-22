import { dreamSectors } from './wenzhou'
import type { Layout, Run } from './sessions'
import { interpolateSampleAt } from '../telemetry/laps'

export type Sector = {
  name: string
  direction: string
  start: number
  end: number
  apex: number
  x: number
  y: number
}
// 以米为尺度重采样。前后各 6 米的弦方向差抑制航拍描线噪声。
export function sectors(layout: Layout, origin: number) {
  const {
    length,
    track: { sections: p },
  } = layout
  let sum = 0
  const edges = p.map((a, i) => {
    const b = p[(i + 1) % p.length],
      s = sum
    sum += Math.hypot(b.x - a.x, b.y - a.y)
    return { a, b, s, end: sum }
  })
  const project = (meters: number) => {
    const s = (((origin + meters) % length) + length) % length
    const e = edges.find((x) => x.end > s) ?? edges[0]
    const k = (s - e.s) / (e.end - e.s)
    return { x: e.a.x + (e.b.x - e.a.x) * k, y: e.a.y + (e.b.y - e.a.y) * k }
  }
  if (layout.track.id === 'wenzhou') return dreamSectors(length, origin, project)
  return splitCourse(length, project)
}

export function splitCourse(length: number, project: (meters: number) => { x: number; y: number }) {
  const n = Math.round(length), step = length / n
  const at = (i: number) => project(i * step)
  const points = Array.from({ length: n }, (_, i) => at(i))
  const curvature = points.map((b, i) => {
    const a = points[(i + n - 6) % n],
      c = points[(i + 6) % n]
    const x = b.x - a.x,
      y = b.y - a.y,
      u = c.x - b.x,
      v = c.y - b.y
    return Math.atan2(x * v - y * u, x * u + y * v) / 6
  })
  const bends: { first: number; last: number; sign: number; angle: number }[] =
    []
  curvature.forEach((k, i) => {
    if (Math.abs(k) < 0.014) return
    const prev = bends[bends.length - 1],
      sign = Math.sign(k)
    if (prev && prev.sign === sign && i - prev.last <= 7) {
      prev.last = i
      prev.angle += Math.abs(k) * step
    } else bends.push({ first: i, last: i, sign, angle: Math.abs(k) * step })
  })
  const turns = bends.filter((t) => t.angle > 0.36 && t.last - t.first >= 5)
  const result: Sector[] = []
  let cursor = 0,
    straight = 0
  function line(end: number) {
    if (end <= cursor) return
    const apex = (cursor + end) / 2
    result.push({
      name: 'S' + ++straight,
      direction: '直道',
      start: cursor,
      end,
      apex,
      ...at(apex / step),
    })
  }
  turns.forEach((t, i) => {
    const next = turns[i + 1]
    const start =
      (t.first - 6) * step - cursor < 6 ? cursor : (t.first - 6) * step
    line(start)
    const end = Math.min(
      length,
      (t.last + 6) * step,
      next ? ((next.first + t.last) * step) / 2 : length,
    )
    // 用累计转角中点定义弯心，避免定半径弯的最大曲率点随采样漂移。
    let angle = 0,
      j = t.first
    for (; j < t.last; j++) {
      angle += Math.abs(curvature[j]) * step
      if (angle >= t.angle / 2) break
    }
    result.push({
      name: 'T' + (i + 1),
      direction: t.sign > 0 ? '右弯' : '左弯',
      start,
      end,
      apex: j * step,
      ...points[j],
    })
    cursor = end
  })
  line(length)
  return result
}
export function measure(r: { item: Run['item']; axis: Pick<Run['axis'], 'timeAt' | 'length'> }, s: Sector) {
  const { axis, item } = r
  const at = (m: number) =>
    interpolateSampleAt(item.samples, item.lap.startT + 1000 * axis.timeAt(m))!
  const entry = at(s.start),
    exit = at(s.end)
  let min = Math.min(entry.speed, exit.speed)
  for (const p of item.samples)
    if (p.t >= entry.t && p.t <= exit.t) min = Math.min(min, p.speed)
  // 仅标注持续的速度变化，不把推断结果标成踏板信号。
  function onset(sign: number, from: number, to: number) {
    for (let m = from; m + 5 <= to; m++) {
      const a = at(m).speed,
        b = at(m + 2.5).speed,
        c = at(m + 5).speed
      if (
        sign * (b - a) > 0.35 &&
        sign * (c - b) > 0.35 &&
        sign * (c - a) > 1.5
      )
        return Math.round(m)
    }
  }
  return {
    time: axis.timeAt(s.end) - axis.timeAt(s.start),
    entry: entry.speed,
    apex: at(s.apex).speed,
    exit: exit.speed,
    min,
    meters: exit.distance - entry.distance,
    slow: onset(-1, Math.max(0, s.start - 25), s.apex),
    fast: onset(
      1,
      Math.max(s.start, s.apex - 8),
      Math.min(axis.length, s.end + 15),
    ),
  }
}
export function review(parts: Sector[], pair: Run[], runs: Run[]) {
  const rows = parts.map((s) => {
    const [a, b] = pair.map((r) => measure(r, s))
    const fastest = pair.map((r) =>
      Math.min(
        ...runs
          .filter((k) => k.driver === r.driver)
          .map((k) => k.axis.timeAt(s.end) - k.axis.timeAt(s.start)),
      ),
    )
    return { s, a, b, delta: b.time - a.time, fastest }
  })
  const theory = pair.map((_, i) =>
    rows.reduce((v, row) => v + row.fastest[i], 0),
  )
  return { rows, theory }
}

export function sectorAt<T extends { s: Sector }>(rows: T[], meters: number) {
  // 交界点归下一段，冲线时保留末段。
  return rows.find(row => meters < row.s.end) ?? rows[rows.length - 1]
}

export function lapPeak(run: Run) {
  let peak = 0
  for (const sample of run.item.samples) {
    if (Number.isFinite(sample.speed)) peak = Math.max(peak, sample.speed)
  }
  return peak
}
