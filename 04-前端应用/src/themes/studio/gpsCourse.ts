import { gatePath } from '../../telemetry/gatePath'
import { valid } from '../../tracks/coordinates'
import { gapMs } from '../../tracks/position'
import { splitCourse } from '../../tracks/sectors'
import type { Sample } from '../../types'

// 用同一条参考圈给各圈编号。没有可信闭环时只画行车线，不猜测弯号。
export function gpsCourse(track: Sample[]) {
  const first = track[0]
  if (track.length < 30 || !first.lapNum || Math.abs(first.lat) > 89.99 ||
    track.some((p, i) => !valid(p) || p.lapNum !== first.lapNum ||
      (i && !(p.t > track[i - 1].t && p.t - track[i - 1].t <= gapMs)))) return
  const route = gatePath([...track, first])
  const { length, pointAtDistance } = route
  if (!(length >= 50 && length <= 30000) || length - route.distance(route.last - 1) > 20) return
  const parts = splitCourse(length, pointAtDistance)
  return {
    length, parts, point: route.point,
    at(sample: Sample) {
      const { x, y } = route.point(sample)
      const s = route.distance(route.nearest(x, y))
      const p = pointAtDistance(s)
      if (Math.hypot(p.x - x, p.y - y) > 15) return
      return s
    },
  }
}

// 计时线可由用户移动。进度跨过模型零点时继续，只有换圈才重置。
export function lapArc(start: number, end: number, length: number, elapsed: number) {
  const distance = (end - start + length) % length
  if (elapsed <= 0 || (elapsed < 1500 && distance > length * .8)) return 0
  return distance
}
