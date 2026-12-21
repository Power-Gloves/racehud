import { pbChild, pbVarint, type PbNode } from './protobuf'
import type { VideoSample } from './types'
import { enrichVideoSamples } from './videoSamples'

// Action 4 dvtm_ac203 的外设消息。时间以视频首帧为零，不能用首次定位作为零点。
export class RemoteGps {
  private origin?: number
  private fixes: VideoSample[] = []

  add(frame: PbNode[] | null, micros: number) {
    if (!Number.isSafeInteger(micros)) return
    this.origin ??= micros
    const t = (micros - this.origin) / 1000
    const remote = pbChild(frame, 4)
    const gps = pbChild(remote, 2)
    const position = pbChild(gps, 1)
    if (pbVarint(position, 1) !== 1 || pbVarint(gps, 4) !== 1) return
    const lat = position?.find(n => n.field === 2)?.double
    const lng = position?.find(n => n.field === 3)?.double
    if (lat == null || lng == null || !Number.isFinite(lat + lng) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return

    const prev = this.fixes[this.fixes.length - 1]
    if (t < 0 || (prev && (t <= prev.t || (lat === prev.lat && lng === prev.lng)))) return
    // protobuf 会省略值为零的分量，不能按数组下标读取。
    const velocity = pbChild(remote, 3)
    const north = velocity?.find(n => n.field === 1)?.float ?? 0
    const east = velocity?.find(n => n.field === 2)?.float ?? 0
    const speed = Math.hypot(north, east) * 3.6
    if (!Number.isFinite(speed) || speed > 600) return
    const heading = speed < 1 ? prev?.heading ?? 0
      : (Math.atan2(east, north) * 180 / Math.PI + 360) % 360
    this.fixes.push({
      t, lat, lng, speed, heading, altitude: 0, sats: 0,
      acceleration: 0, gLong: 0, gLat: 0, distance: 0,
    })
  }

  finish() {
    if (this.fixes.length < 2) return
    enrichVideoSamples(this.fixes, true)
    return this.fixes
  }
}
