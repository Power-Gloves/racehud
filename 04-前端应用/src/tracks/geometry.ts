import * as T from 'three'
import type { Section } from './coordinates'

// 在注册赛道时只采样一次，供匹配器、路面、白线和小地图共同使用。
export function smoothSections(
  road: readonly Section[],
  count: number,
  arcLengthDivisions = 4096,
): Section[] {
  const curve = new T.CatmullRomCurve3(
    road.map(({ x, y }) => new T.Vector3(x, 0, y)),
    true,
  )
  curve.arcLengthDivisions = arcLengthDivisions

  const dots = curve.getSpacedPoints(count)
  dots.pop()
  // 与中心线共享弧长参数，在相邻航拍断面之间插值。
  return dots.map((point, i) => {
    const u = curve.getUtoTmapping(i / count, 0) * road.length
    const j = Math.floor(u),
      f = u - j
    const a = road[j],
      b = road[(j + 1) % road.length]
    return {
      x: point.x,
      y: point.z,
      left: a.left * (1 - f) + b.left * f,
      right: a.right * (1 - f) + b.right * f,
    }
  })
}
