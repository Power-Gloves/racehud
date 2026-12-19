import { valid, type Frame, type Point } from './coordinates'
import type { Sample } from '../types'
export type Translation = Point & { at?: (sampleTime: number) => Point }
export interface Device {
  vehicleId: string
  deviceId: string
  // 独立标定得到的修正量。天线相对车体参考点，单位米。
  antenna?: { forward: number; right: number }
  translation?: Translation
  clock?: { epochMs: number; offsetMs: number; driftPpm: number }
}
export interface Position extends Point {
  t: number
  eventTime: number
  segment: number
  sampleIndex: number
  speed: number
  quality: 'measured' | 'repaired' | 'uncertain'
}
export const gapMs = 500
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function locate(
  samples: readonly Sample[],
  frame: Frame,
  device: Device,
) {
  const { clock, translation, antenna } = device
  const points: Position[] = []
  let segment = 0,
    skipped = 0
  for (const [sampleIndex, s] of samples.entries()) {
    const prev = points[points.length - 1]
    if (!valid(s) || !Number.isFinite(s.t) || (prev && s.t <= prev.t)) {
      skipped++
      continue
    }
    const p = frame.project(s)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      skipped++
      continue
    }
    if (prev && s.t - prev.t > gapMs) segment++
    const speed = Number.isFinite(s.speed) ? Math.max(0, s.speed / 3.6) : 0
    const eventTime =
      s.t +
      (clock
        ? clock.offsetMs + ((s.t - clock.epochMs) * clock.driftPpm) / 1e6
        : 0)
    points.push({
      ...p,
      t: s.t,
      eventTime,
      sampleIndex,
      segment,
      speed,
      quality: 'measured',
    })
  }
  // 仅修复两侧都异常且跨过该点仍符合速度的孤立跳点，不向赛道中心吸附。
  const limit = (a: Position, b: Position) =>
    2 + (Math.max(6, a.speed, b.speed) * 1.8 * (b.t - a.t)) / 1000
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      p = points[i],
      b = points[i + 1]
    if (a.segment !== b.segment || b.t - a.t > gapMs) continue
    if (
      distance(a, p) > limit(a, p) &&
      distance(p, b) > limit(p, b) &&
      distance(a, b) <= limit(a, b)
    ) {
      const f = (p.t - a.t) / (b.t - a.t)
      p.x = a.x + (b.x - a.x) * f
      p.y = a.y + (b.y - a.y) * f
      p.quality = 'repaired'
    }
  }
  let split = 0
  const localized = points.map((p, i) => {
    const a = points[i - 1],
      b = points[i + 1]
    if (a && a.segment === p.segment && distance(a, p) > limit(a, p)) {
      split++
      p.quality = 'uncertain'
    }
    const shift = translation?.at?.(p.t) ?? translation
    let x = p.x + (shift?.x ?? 0),
      y = p.y + (shift?.y ?? 0)
    if (antenna) {
      const start =
        a && a.segment === p.segment && distance(a, p) <= limit(a, p) ? a : p
      const end =
        b && b.segment === p.segment && distance(p, b) <= limit(p, b) ? b : p
      const length = distance(start, end)
      if (length > 0.2) {
        const dx = (end.x - start.x) / length,
          dy = (end.y - start.y) / length
        x -= dx * antenna.forward - dy * antenna.right
        y -= dy * antenna.forward + dx * antenna.right
      } else p.quality = 'uncertain'
    }
    return { ...p, x, y, segment: p.segment + split }
  })
  return { device, points: localized, skipped }
}
