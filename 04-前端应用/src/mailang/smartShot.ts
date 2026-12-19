import { MathUtils } from 'three'
import type { ReplayPath } from './replay'

// 用轨迹时间采样，拖动进度、实时播放和逐帧编码使用相同的取景。
export function smartShot(
  { at, start, end }: NonNullable<ReturnType<ReplayPath>>,
  time: number,
  radius: number,
  aspect: number,
) {
  const before = Math.max(start, time - 500)
  const after = Math.min(end, time + 500)
  const speed = (at(after).distanceTo(at(before)) * 3600) / Math.max(1, after - before)
  const pace = MathUtils.smoothstep(speed, 20, 75)
  // 用稍偏前的时间窗预判弯向，减轻短距离 GPS 抖动。
  const heading = at(time + 800).sub(at(time - 400)).normalize()
  const lead = 0.9 + 1.3 * pace
  const cruise = 17 + 2.6 * pace
  // 竖屏为横向车距留出空间。平滑取大值，避免车距跨过阈值时突然变焦。
  const fit = (radius + 1.65) / (0.24 * Math.min(aspect, 1))
  const distance = (cruise + fit + Math.hypot(cruise - fit, 3)) / 2
  return { heading, lead, distance }
}
