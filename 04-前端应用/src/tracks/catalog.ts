import { wenzhou } from './wenzhou'
import { supermali } from './supermali'
import { smoothSections } from './geometry'
import type { Sample } from '../types'
import { pixel, road } from './mailang'
import type { Track } from './coordinates'
import { locate, type Device } from './position'
import { compileTrack } from './matcher'
import { chiyuan, isChiyuan, branchMatch } from './chiyuan'

// 航拍图仿射标定仅存于该场地适配层，后续赛道可直接采用 localFrame。
export const mailang: Track = {
  id: 'mailang',
  version: '1',
  layout: 'main',
  direction: 'forward',
  name: '麦浪卡丁车场',
  source: 'aerial',
  frame: {
    origin: { lat: 35.305925, lng: 114.042612 },
    project(s) {
      const [x, y] = pixel(s)
      return { x: (x - 2048) / 15, y: (y - 1152) / 15 }
    },
  },
  sections: smoothSections(
    road.map(([x, y, width]) => ({
      x: (x - 2048) / 15,
      y: (y - 1152) / 15,
      left: width / 30,
      right: width / 30,
    })),
    2400,
  ),
}
// 赛道库预览只需要断面和长度。仅对通过支路核验的布局建立空间索引。
function indexedOnDemand(track: Track): ReturnType<typeof compileTrack> {
  let index: ReturnType<typeof compileTrack> | undefined
  const length = track.sections.reduce((sum, a, i, all) => {
    const b = all[(i + 1) % all.length]
    return sum + Math.hypot(a.x - b.x, a.y - b.y)
  }, 0)
  return {
    track,
    length,
    match: (points) => (index ??= compileTrack(track)).match(points),
  }
}
export const catalog = [
  compileTrack(mailang),
  ...chiyuan.map(indexedOnDemand),
  indexedOnDemand(supermali),
  indexedOnDemand(wenzhou),
]
export const defaultDevice: Device = { vehicleId: 'primary', deviceId: 'gps' }
export function identify(
  samples: Sample[],
  library = catalog,
  device = defaultDevice,
  partial = false,
) {
  const positions = new Map<Track['frame'], ReturnType<typeof locate>>()
  const candidates = library.filter(({ track, length, match }) => {
    if (samples.length < 3) return false
    const result =
      positions.get(track.frame) ?? locate(samples, track.frame, device)
    positions.set(track.frame, result)
    const { points } = result
    if (points.length < samples.length * 0.85) return false
    if (!partial && isChiyuan(track) && !branchMatch(track, points))
      return false
    const hits = match(points)
    const bins = new Set<number>()
    let good = 0
    for (const m of hits)
      if (m && m.status !== 'ambiguous' && m.edge < 3) {
        bins.add(Math.floor((m.s / length) * 40))
        good++
      }
    if (bins.size < (partial ? 3 : 32)) return false
    if (good >= points.length * 0.8) return true
    // 长时间在维修区等候的完整场次，再按已计时的行驶段核对，仍要求全场覆盖。
    if (track !== supermali || partial) return false
    const timed = points.filter((p) => (samples[p.sampleIndex].lapNum ?? 0) > 0)
    if (timed.length < 100 || timed.length === points.length) return false
    const covered = new Set<number>()
    let valid = 0
    for (const m of match(timed)) {
      if (!m || m.status === 'ambiguous' || m.edge >= 3) continue
      covered.add(Math.floor((m.s * 40) / length))
      valid++
    }
    return valid >= timed.length * 0.8 && covered.size >= 32
  })
  return candidates.length === 1 ? candidates[0] : undefined
}
