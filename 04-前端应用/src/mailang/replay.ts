import { Vector3 } from 'three'
import type { Sample } from '../types'
import type { Point } from '../tracks/coordinates'
import { defaultDevice } from '../tracks/catalog'
import { locate } from '../tracks/position'
import type { compileTrack } from '../tracks/matcher'
import { buildPath, type Smoothing } from './path'

// 定位和匹配独立于镜头与平滑。轨迹断开时隐藏车辆，恢复后重新开始尾迹。
export function prepareReplay(
  samples: Sample[],
  layout: ReturnType<typeof compileTrack>,
  shift?: Point,
  device = defaultDevice,
) {
  const { points } = locate(samples, layout.track.frame, device)
  const matches = layout.match(points)
  const groups: { t: number; p: Vector3 }[][] = []
  for (const p of points) {
    const group = groups[p.segment] ?? (groups[p.segment] = [])
    group.push({
      t: p.t,
      p: new Vector3(p.x - (shift?.x ?? 0), 0.16, p.y - (shift?.y ?? 0)),
    })
  }
  return {
    points,
    matches,
    path(mode: Smoothing) {
      const paths = groups
        .filter(Boolean)
        .map((g) => ({
          start: g[0].t,
          end: g[g.length - 1].t,
          at: buildPath(g, mode),
        }))
      return (time: number) =>
        paths.find((g) => time >= g.start && time <= g.end)
    },
  }
}
export type ReplayPath = ReturnType<ReturnType<typeof prepareReplay>['path']>
