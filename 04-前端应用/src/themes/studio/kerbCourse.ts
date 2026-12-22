import { defaultDevice, identify } from '../../tracks/catalog'
import { locate } from '../../tracks/position'
import { sectors } from '../../tracks/sectors'
import type { Sample } from '../../types'
import { gpsCourse, lapArc } from './gpsCourse'

// 随选中主题加载，避免把三维赛道和 Three.js 带进工作台首屏。
export function kerbCourse(track: Sample[]) {
  const layout = identify(track)
  const gps = layout ? undefined : gpsCourse(track)
  if (!layout && !gps) return
  const toLocal = layout ? layout.track.frame.project : gps!.point
  const sections = layout ? layout.track.sections : track.map(toLocal)
  const parts = layout ? sectors(layout, 0) : gps!.parts
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y } of sections) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  const w = right - left, h = bottom - top
  const scale = Math.min(240 / w, 128 / h)
  const project = (p: { x: number; y: number }): [number, number] => [
    179 + (p.x - left - w / 2) * scale, 60 + (p.y - top) * scale,
  ]
  const path = new Path2D()
  sections.forEach((p, i) => i ? path.lineTo(...project(p)) : path.moveTo(...project(p)))
  path.closePath()
  function distance(sample: Sample) {
    if (!layout) return gps!.at(sample)
    const hit = layout.match(locate([sample], layout.track.frame, defaultDevice).points)[0]
    if (hit && hit.status !== 'ambiguous' && hit.edge <= 3) return hit.s
  }
  const length = (layout?.length ?? gps!.length) * scale
  const origins = new Map<number, number>()
  return {
    path, bottom: 60 + h * scale,
    progress(start: Sample, end: number, elapsed: number) {
      let origin = origins.get(start.t)
      if (origin == null) {
        const s = distance(start)
        if (s == null) return
        origin = s * scale
        origins.set(start.t, origin)
      }
      return { origin, length, run: lapArc(origin, end, length, elapsed) }
    },
    proj: (lat: number, lng: number) => project(toLocal({ lat, lng })),
    at(sample: Sample) {
      const s = distance(sample)
      if (s == null) return
      return { part: parts.find(p => s < p.end), distance: s * scale }
    },
  }
}
