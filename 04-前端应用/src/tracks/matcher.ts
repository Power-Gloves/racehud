import type { Track } from './coordinates'
import type { Position } from './position'
export type Match = {
  s: number
  d: number
  edge: number
  status: 'inside' | 'outside' | 'ambiguous'
}
const wrap = (d: number, length: number) => d - length * Math.round(d / length)

// 投影只用于计算沿程和横向量，不修改世界坐标。正 d 在行驶方向左侧。
export function compileTrack(track: Track) {
  let length = 0
  const segments = track.sections.map((a, i) => {
    const b = track.sections[(i + 1) % track.sections.length]
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy),
      s = length
    if (
      !(
        len > 0 &&
        a.left > 0 &&
        a.right > 0 &&
        Number.isFinite(len + a.left + a.right)
      )
    )
      throw Error('无效赛道断面')
    length += len
    return { a, b, ux: dx / len, uy: dy / len, len, s }
  })
  if (segments.length < 3) throw Error('闭合赛道至少需要三个断面')
  // 网格仅筛选候选段。长直道覆盖的所有格子均需入索引。
  const cell = (n: number) => Math.floor(n / 12)
  const grid = new Map<string, typeof segments>()
  for (const seg of segments) {
    const { a, b } = seg
    const margin = Math.max(a.left, b.left, a.right, b.right) + 6
    for (
      let i = cell(Math.min(a.x, b.x) - margin);
      i <= cell(Math.max(a.x, b.x) + margin);
      i++
    )
      for (
        let j = cell(Math.min(a.y, b.y) - margin);
        j <= cell(Math.max(a.y, b.y) + margin);
        j++
      ) {
        const key = i + ',' + j
        const bucket = grid.get(key)
        if (bucket) bucket.push(seg)
        else grid.set(key, [seg])
      }
  }
  // 内侧轮迹半径远小于中心线半径，按车速强推沿程会把出弯点判到草地。
  const progressWeight = track.preferNearestEdge ? 0.025 : 0.55
  function match(points: readonly Position[]) {
    const matches: (Match | undefined)[] = []
    let previous: Match | undefined
    for (const [i, p] of points.entries()) {
      const prev = points[i - 1],
        next = points[i + 1]
      const start = prev?.segment === p.segment ? prev : p,
        end = next?.segment === p.segment ? next : p
      if (start === p) previous = undefined
      const dx = end.x - start.x,
        dy = end.y - start.y,
        dist = Math.hypot(dx, dy)
      const expected = previous
        ? ((prev.speed + p.speed) * (p.t - prev.t)) / 2000
        : 0
      let best: Match | undefined,
        cost = Infinity,
        alternate = Infinity
      const nearby = grid.get(cell(p.x) + ',' + cell(p.y)) ?? []
      for (const { a, b, ux, uy, len, s } of nearby) {
        const x = p.x - a.x,
          y = p.y - a.y
        const along = Math.max(0, Math.min(len, x * ux + y * uy))
        const u = along / len,
          d = x * uy - y * ux
        const width =
          d > 0
            ? a.left * (1 - u) + b.left * u
            : a.right * (1 - u) + b.right * u
        const range = Math.hypot(x - along * ux, y - along * uy)
        if (range > width + 6) continue
        const heading = dist > 0.4 ? (dx * ux + dy * uy) / dist : 1
        if (heading < -0.3) continue
        const arc = (s + along) % length
        const error = previous
          ? Math.abs(wrap(arc - previous.s - expected, length))
          : 0
        if (error > Math.max(10, expected * 2 + 4)) continue
        const score = range + 4 * (1 - heading) + error * progressWeight
        const distinct = best && Math.abs(wrap(arc - best.s, length)) > 10
        if (score < cost) {
          if (distinct) alternate = cost
          cost = score
          best = {
            s: arc,
            d,
            edge: range - width,
            status: range > width ? 'outside' : 'inside',
          }
        } else if (distinct) alternate = Math.min(alternate, score)
      }
      if (best && alternate - cost < 0.5) best.status = 'ambiguous'
      matches.push(best)
      previous = best?.status === 'ambiguous' ? undefined : best
    }
    return matches
  }
  return { track, length, match }
}
