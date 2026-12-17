import { smoothSections } from './geometry'
import type { Sample } from '../types'
import { pixel, road } from './mailang'
import type { Track } from './coordinates'
import { locate, type Device } from './position'
import { compileTrack } from './matcher'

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
export const catalog = [compileTrack(mailang)]
export const defaultDevice: Device = { vehicleId: 'primary', deviceId: 'gps' }
export function identify(
  samples: Sample[],
  library = catalog,
  device = defaultDevice,
  partial = false,
) {
  const candidates = library.filter(({ track, length, match }) => {
    if (samples.length < 3) return false
    const { points } = locate(samples, track.frame, device)
    if (points.length < samples.length * 0.85) return false
    const hits = match(points)
    const bins = new Set<number>()
    let good = 0
    for (const m of hits)
      if (m && m.status !== 'ambiguous' && m.edge < 3) {
        bins.add(Math.floor((m.s / length) * 40))
        good++
      }
    return good >= points.length * 0.8 && bins.size >= (partial ? 3 : 32)
  })
  return candidates.length === 1 ? candidates[0] : undefined
}
