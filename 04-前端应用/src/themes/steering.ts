import type { HudFrame } from './types'

// 仅用于 HUD 示意。轴距沿用卡丁车模型，传动比为演示假设，不能还原反打或侧滑。
const wheelbase = 1.06
const ratio = 6
const windowMs = 300

export function steeringAngle({ samples, playheadT: t, current, meta }: HudFrame): number | null {
  if (
    !current ||
    !Number.isFinite(t) ||
    !Number.isFinite(current.speed) ||
    !samples.length ||
    t < samples[0].t ||
    t > samples[samples.length - 1].t
  )
    return null
  // 无航向列的 VBO 会用 0 填充横向 G，不能把它当作直行。
  if (meta.columns.includes('velocity') && !meta.columns.includes('heading')) return null
  // 以播放时间为中心平滑横向 G。拖动时间轴和不同帧率导出得到相同的角度。
  let lo = 0,
    hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (samples[mid].t < t) lo = mid + 1
    else hi = mid
  }
  if (lo && samples[lo].t !== t && samples[lo].t - samples[lo - 1].t > 500) return null
  if (current.speed < 6) return 0
  let sum = 0,
    weight = 0
  while (lo > 0 && t - samples[lo - 1].t < windowMs) lo--
  for (let i = lo; i < samples.length; i++) {
    const s = samples[i]
    const u = (s.t - t) / windowMs
    if (u >= 1) break
    if (
      !Number.isFinite(s.gLat) ||
      !Number.isFinite(s.speed) ||
      s.speed < 6 ||
      (i > 0 && s.t - samples[i - 1].t > 500)
    )
      continue
    const w = (1 - u * u) ** 2
    const curvature = (9.80665 * s.gLat) / (s.speed / 3.6) ** 2
    sum += Math.max(-0.32, Math.min(0.32, curvature)) * w
    weight += w
  }
  if (!weight) return null
  const degrees = (Math.atan((wheelbase * sum) / weight) * ratio * 180) / Math.PI
  const fade = Math.min(1, (current.speed - 6) / 6)
  return Math.abs(degrees * fade) < 0.6 ? 0 : degrees * fade
}
