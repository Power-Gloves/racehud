import { defaultDevice, identify } from '../../tracks/catalog'
import { locate } from '../../tracks/position'
import { sectors } from '../../tracks/sectors'
import type { Sample } from '../../types'

// 随选中主题加载，避免把三维赛道和 Three.js 带进工作台首屏。
export function kerbCourse(track: Sample[]) {
  const layout = identify(track)
  if (!layout) return
  const { sections, frame } = layout.track
  const parts = sectors(layout, 0)
  const xs = sections.map(p => p.x), ys = sections.map(p => p.y)
  const left = Math.min(...xs), top = Math.min(...ys)
  const w = Math.max(...xs) - left, h = Math.max(...ys) - top
  const scale = Math.min(240 / w, 128 / h)
  const project = (p: { x: number; y: number }): [number, number] => [
    179 + (p.x - left - w / 2) * scale, 60 + (p.y - top) * scale,
  ]
  const path = new Path2D()
  sections.forEach((p, i) => i ? path.lineTo(...project(p)) : path.moveTo(...project(p)))
  path.closePath()
  return {
    path, bottom: 60 + h * scale,
    proj: (lat: number, lng: number) => project(frame.project({ lat, lng })),
    at(sample: Sample) {
      const hit = layout.match(locate([sample], frame, defaultDevice).points)[0]
      if (!hit || hit.status === 'ambiguous' || hit.edge > 3) return
      const part = parts.find(s => hit.s < s.end)
      return { part, distance: hit.s * scale }
    },
  }
}
