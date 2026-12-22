import { buildLapAnalysis } from '../telemetry/lapAnalysis'
import type { ComparableLap } from '../telemetry/lapCompare'
import { localFrame } from './coordinates'
import { closedLoop } from './autoLayout'

// 无场景时只允许同位置、同方向、同起点的完整圈做二维对比。
export function gpsPair(items: ComparableLap[], other?: ComparableLap[]) {
  const loops = items.filter(closedLoop)
  const anchor = loops.find(l => l.lap.isBest) ?? loops[0]
  if (!anchor) return
  const f = localFrame(anchor.samples[0])
  const compatible = (item: ComparableLap) => {
    if (item === anchor) return true
    const start = f.project(item.samples[0])
    if (Math.hypot(start.x, start.y) > 15) return false
    const a = anchor.samples, b = item.samples
    const lengthA = a[a.length - 1].distance - a[0].distance
    const lengthB = b[b.length - 1].distance - b[0].distance
    if (!(lengthA > 50) || Math.abs(lengthB / lengthA - 1) > .15) return false
    // 先按等里程检查顺序和位置，避免为大量候选圈逐一计算秒差。
    let close = 0
    for (let i = 0; i < 40; i++) {
      const sample = (points: typeof a, length: number) => {
        const target = points[0].distance + i * length / 40
        let l = 0, r = points.length - 1
        while (l < r) {
          const m = (l + r) >> 1
          if (points[m].distance < target) l = m + 1
          else r = m
        }
        return f.project(points[l])
      }
      const p = sample(a, lengthA), q = sample(b, lengthB)
      if (Math.hypot(p.x - q.x, p.y - q.y) < 20) close++
    }
    return close >= 36
  }
  const laps = loops.filter(compatible)
  const second = other?.filter(closedLoop).filter(compatible)
  const b = second ? second[0] : laps.find(l => l !== anchor)
  if (!b || buildLapAnalysis(anchor, b).alignment !== 'position') return
  return { laps, second, anchor }
}
