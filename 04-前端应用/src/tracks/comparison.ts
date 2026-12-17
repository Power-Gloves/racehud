import type { ComparableLap } from '../telemetry/lapCompare'
import type { Match } from './matcher'
import type { Position } from './position'

type Knot = { time: number; distance: number }
function interpolate(knots: Knot[], v: number, key: keyof Knot) {
  let lo = 0,
    hi = knots.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (knots[mid][key] <= v) lo = mid
    else hi = mid
  }
  const a = knots[lo],
    b = knots[hi],
    out = key === 'time' ? 'distance' : 'time'
  const f = Math.min(1, Math.max(0, (v - a[key]) / (b[key] - a[key])))
  return a[out] + f * (b[out] - a[out])
}
// 先展开闭合赛道的沿程，再消除计时线两个端点的亚米级闭合误差。
export function progress(
  lap: ComparableLap['lap'],
  length: number,
  points: Position[],
  matches: (Match | undefined)[],
) {
  if (
    !Number.isFinite(length) ||
    length <= 0 ||
    points.length < 2 ||
    points[0].t !== lap.startT ||
    points[points.length - 1]?.t !== lap.endT
  )
    return
  let s = 0
  const knots: Knot[] = []
  for (const [i, p] of points.entries()) {
    const m = matches[i]
    if (
      !m ||
      !Number.isFinite(m.s) ||
      m.status === 'ambiguous' ||
      p.segment !== 0
    )
      return
    if (i) {
      if (p.t <= points[i - 1].t) return
      const step = m.s - matches[i - 1]!.s
      const ds = step - length * Math.round(step / length)
      if (ds < -1 || ds > Math.max(6, (p.t - points[i - 1].t) * 0.055)) return
      s += ds
    }
    const time = (p.t - lap.startT) / 1000
    if (i && s <= knots[knots.length - 1].distance) {
      if (time - knots[knots.length - 1].time > 0.5 || i === points.length - 1)
        return
      continue
    }
    knots.push({ time, distance: s })
  }
  if (Math.abs(s - length) > 3 || knots.length < 2) return
  for (const k of knots) k.distance *= length / s
  knots[knots.length - 1].distance = length
  return {
    length,
    duration: lap.lapTime,
    origin: matches[0]!.s,
    timeAt: (distance: number) => interpolate(knots, distance, 'distance'),
    distanceAt: (time: number) => interpolate(knots, time, 'time'),
  }
}
export type Progress = NonNullable<ReturnType<typeof progress>>
export function sameGate(a: Progress, b: Progress) {
  const diff = Math.abs(a.origin - b.origin)
  return a.length === b.length && Math.min(diff, a.length - diff) <= 3
}
export function compareAt(
  a: Progress,
  b: Progress,
  elapsed: number,
  distanceMode: boolean,
) {
  const ta = Math.min(a.duration, elapsed),
    s = a.distanceAt(ta),
    bt = b.timeAt(s)
  const tb = distanceMode ? bt : Math.min(b.duration, elapsed)
  return { times: [ta, tb], s, delta: bt - ta, gap: s - b.distanceAt(tb) }
}
